// The reviewer's side: the queue, and passing or returning a submitted round.
import type { Decision, Issue, ReviewedRow, ReviewListResponse, ReviewResponse, TaskStatus } from '../../shared/api';
import type { AppContext } from '../context';
import { changes, transaction } from '../db';
import { badRequest, conflict, invalid, notFound } from '../http';
import type { LoadedProject } from '../projects/loader';
import { getTask, recordEvent, type TaskRecord } from './records';
import { summarize, userName } from './tasks';

export interface ParsedReview {
  round: number;
  decision: Decision;
  checked: number[];
  comment: string;
}

export function parseReviewRequest(body: unknown, checklistLength: number): ParsedReview {
  const { round, decision, checked, comment } = (body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(round) || (round as number) < 1) throw badRequest('round must be the round shown on the page');
  if (decision !== 'pass' && decision !== 'fail') throw badRequest('decision must be "pass" or "fail"');
  if (
    !Array.isArray(checked) ||
    checked.some((i) => !Number.isInteger(i) || i < 0 || i >= checklistLength) ||
    new Set(checked).size !== checked.length
  ) {
    throw badRequest(`checked must list checklist item numbers from 0 to ${checklistLength - 1}, each once`);
  }
  if (comment !== undefined && typeof comment !== 'string') throw badRequest('comment must be text');
  if (typeof comment === 'string' && comment.length > 5000) throw badRequest('comment must be at most 5000 characters');
  return { round: round as number, decision, checked: checked as number[], comment: (comment ?? '').trim() };
}

/** Oldest first, so nothing waits long. */
function waitingTasks(ctx: AppContext, projectId: string): TaskRecord[] {
  return ctx.db
    .prepare(`SELECT * FROM tasks WHERE project_id = ? AND status = 'submitted' ORDER BY updated_at, id`)
    .all(projectId) as unknown as TaskRecord[];
}

export function nextReview(ctx: AppContext, projectId: string): number | null {
  return waitingTasks(ctx, projectId)[0]?.id ?? null;
}

export function reviewQueue(ctx: AppContext, project: LoadedProject, reviewerId: string): ReviewListResponse {
  const rows = ctx.db
    .prepare(
      `SELECT r.task_id, a.round, r.decision, r.created_at, t.item_id, t.status, t.worker_id
         FROM reviews r
         JOIN annotations a ON a.id = r.annotation_id
         JOIN tasks t ON t.id = r.task_id
        WHERE t.project_id = ? AND r.reviewer_id = ?
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT 50`,
    )
    .all(project.id, reviewerId) as {
    task_id: number;
    round: number;
    decision: Decision;
    created_at: number;
    item_id: string;
    status: TaskStatus;
    worker_id: string | null;
  }[];
  const reviewed: ReviewedRow[] = rows.map((r) => ({
    taskId: r.task_id,
    itemId: r.item_id,
    round: r.round,
    decision: r.decision,
    reviewedAt: r.created_at,
    status: r.status,
    workerName: userName(ctx, r.worker_id),
  }));
  return { waiting: waitingTasks(ctx, project.id).map((row) => summarize(ctx, row)), reviewed };
}

/** Why a review of `round` cannot be recorded, given the task as it is now. Null if it can. */
function reviewConflict(ctx: AppContext, task: TaskRecord, round: number) {
  if (task.status === 'submitted' && task.submit_count === round) return null;
  const done = ctx.db
    .prepare(
      `SELECT r.reviewer_id, r.decision FROM reviews r JOIN annotations a ON a.id = r.annotation_id
        WHERE a.task_id = ? AND a.round = ?`,
    )
    .get(task.id, round) as { reviewer_id: string; decision: Decision } | undefined;
  if (done) {
    return conflict(
      'already_reviewed',
      `Round ${round} was already ${done.decision === 'pass' ? 'passed' : 'returned'} by ${userName(ctx, done.reviewer_id)}.`,
    );
  }
  if (task.status === 'submitted' && task.submit_count > round) {
    return conflict('stale', `This task is now at round ${task.submit_count}. Reload to see the latest submission.`);
  }
  return conflict('not_submitted', 'This task is not waiting for review.');
}

/**
 * Record a decision on the round the reviewer saw. Pass needs every checklist
 * item ticked; return needs a comment. The task moves only if it is still
 * waiting for review in that round, so two reviewers cannot both decide.
 */
export function reviewTask(ctx: AppContext, project: LoadedProject, taskId: number, reviewerId: string, review: ParsedReview): ReviewResponse {
  const task = getTask(ctx, project.id, taskId);
  if (!task) throw notFound(`There is no task #${taskId} in this project`);
  const early = reviewConflict(ctx, task, review.round);
  if (early) throw early;

  const checklist = project.definition.review.checklist;
  const failedChecks = checklist.filter((_, i) => !review.checked.includes(i));
  const issues: Issue[] = [];
  if (review.decision === 'pass' && failedChecks.length) {
    issues.push({ path: ['checked'], message: `To pass, tick every checklist item. Not ticked: ${failedChecks.join('; ')}` });
  }
  if (review.decision === 'fail' && !review.comment) {
    issues.push({ path: ['comment'], message: 'Say what the worker should fix' });
  }
  if (issues.length) throw invalid('The review is not complete', issues);

  const annotation = ctx.db.prepare('SELECT id FROM annotations WHERE task_id = ? AND round = ?').get(taskId, review.round) as
    | { id: number }
    | undefined;
  if (!annotation) throw conflict('stale', 'This round has no stored answer. Reload the task.');

  const to: TaskStatus = review.decision === 'pass' ? 'passed' : 'returned';
  transaction(ctx.db, () => {
    const now = ctx.now();
    const updated = ctx.db
      .prepare(
        `UPDATE tasks SET status = :to, updated_at = :now
          WHERE project_id = :project AND id = :task AND status = 'submitted' AND submit_count = :round`,
      )
      .run({ to, now, project: project.id, task: taskId, round: review.round });
    if (changes(updated) === 0) {
      throw reviewConflict(ctx, getTask(ctx, project.id, taskId)!, review.round) ?? conflict('changed', 'This task changed. Reload and try again.');
    }
    ctx.db
      .prepare(
        `INSERT INTO reviews (task_id, annotation_id, reviewer_id, decision, comment, failed_checks, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(taskId, annotation.id, reviewerId, review.decision, review.comment, JSON.stringify(failedChecks), now);
    recordEvent(ctx, {
      projectId: project.id,
      taskId,
      actorId: reviewerId,
      type: to,
      from: 'submitted',
      to,
      detail: { round: review.round, ...(failedChecks.length ? { failedChecks } : {}) },
    });
  });

  return { decision: review.decision, next: nextReview(ctx, project.id) };
}
