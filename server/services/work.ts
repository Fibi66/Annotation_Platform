// The worker's side: my tasks and submitting an annotation.
import { checkAnnotation } from '../../shared/annotation/schema';
import type { SubmitResponse, WorkListResponse } from '../../shared/api';
import type { AppContext } from '../context';
import { changes, transaction } from '../db';
import { badRequest, conflict, invalid, notFound } from '../http';
import { missingMedia } from '../projects/items';
import type { LoadedProject } from '../projects/loader';
import { getItemData, getTask, recordEvent, type TaskRecord } from './records';
import { summarize } from './tasks';

export function listMyTasks(ctx: AppContext, project: LoadedProject, workerId: string): WorkListResponse {
  const rows = ctx.db
    .prepare('SELECT * FROM tasks WHERE project_id = ? AND worker_id = ? ORDER BY id')
    .all(project.id, workerId) as unknown as TaskRecord[];
  const tasks = rows.map((row) => summarize(ctx, row));
  return {
    todo: tasks.filter((t) => t.status === 'assigned'),
    returned: tasks.filter((t) => t.status === 'returned').sort((a, b) => a.updatedAt - b.updatedAt),
    submitted: tasks.filter((t) => t.status === 'submitted' || t.status === 'passed').sort((a, b) => b.updatedAt - a.updatedAt),
  };
}

/** My next task: returned ones first, then the oldest to-do. */
export function nextTaskFor(ctx: AppContext, projectId: string, workerId: string): number | null {
  const row = ctx.db
    .prepare(
      `SELECT id FROM tasks WHERE project_id = ? AND worker_id = ? AND status IN ('returned', 'assigned')
        ORDER BY CASE status WHEN 'returned' THEN 0 ELSE 1 END, CASE status WHEN 'returned' THEN updated_at ELSE 0 END, id
        LIMIT 1`,
    )
    .get(projectId, workerId) as { id: number } | undefined;
  return row?.id ?? null;
}

export function parseSubmitRequest(body: unknown): { seenRound: number; result: unknown } {
  const { seenRound, result } = (body ?? {}) as { seenRound?: unknown; result?: unknown };
  if (!Number.isInteger(seenRound) || (seenRound as number) < 0) throw badRequest('seenRound must be the round shown when the page was opened');
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw badRequest('result must be an annotation object');
  return { seenRound: seenRound as number, result };
}

/** Why a submit cannot go through, given the task as it is now. Null if it can. */
function submitConflict(task: TaskRecord, workerId: string, seenRound: number) {
  if (task.worker_id !== workerId) return conflict('not_yours', 'This task is not assigned to you (it may have been reassigned).');
  if (task.status === 'passed') return conflict('already_passed', 'This task has already passed review.');
  if (task.status === 'submitted') return conflict('already_submitted', 'This task is already submitted and waiting for review.');
  if (task.submit_count !== seenRound) {
    return conflict('stale', 'This task changed after you opened it. Refresh to see the latest review.');
  }
  return null;
}

/**
 * Check the annotation against the project's output format, then in one
 * transaction: move the task to submitted (only if it is still mine, still to
 * do or returned, and still in the round the page showed), store the round,
 * and record the event.
 */
export function submitAnnotation(
  ctx: AppContext,
  project: LoadedProject,
  taskId: number,
  workerId: string,
  body: { seenRound: number; result: unknown },
): SubmitResponse {
  const task = getTask(ctx, project.id, taskId);
  if (!task) throw notFound(`There is no task #${taskId} in this project`);
  const early = submitConflict(task, workerId, body.seenRound);
  if (early) throw early;

  const missing = missingMedia(project, getItemData(ctx, project.id, task.item_id));
  if (missing.length) throw conflict('media_missing', `File not found: ${missing.join(', ')}. This task cannot be submitted.`);

  const checked = checkAnnotation(project.annotationSchema, body.result);
  if (!checked.ok) throw invalid('The annotation does not match the project format', checked.issues);

  const round = body.seenRound + 1;
  transaction(ctx.db, () => {
    const now = ctx.now();
    const updated = ctx.db
      .prepare(
        `UPDATE tasks SET status = 'submitted', submit_count = submit_count + 1, updated_at = :now
          WHERE project_id = :project AND id = :task AND worker_id = :worker
            AND status IN ('assigned', 'returned') AND submit_count = :seen`,
      )
      .run({ now, project: project.id, task: taskId, worker: workerId, seen: body.seenRound });
    if (changes(updated) === 0) {
      // Someone else changed the task between the checks above and this update.
      throw submitConflict(getTask(ctx, project.id, taskId)!, workerId, body.seenRound) ?? conflict('changed', 'This task changed. Refresh and try again.');
    }
    ctx.db
      .prepare('INSERT INTO annotations (task_id, round, worker_id, result, submitted_at) VALUES (?, ?, ?, ?, ?)')
      .run(taskId, round, workerId, JSON.stringify(checked.value), now);
    recordEvent(ctx, {
      projectId: project.id,
      taskId,
      actorId: workerId,
      type: 'submitted',
      from: task.status,
      to: 'submitted',
      detail: { round },
    });
  });

  return { round, next: nextTaskFor(ctx, project.id, workerId) };
}
