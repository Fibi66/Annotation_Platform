// Admin actions: import items, create tasks, assign tasks.
import type { AssignResult, CreateTasksResult, ImportResult } from '../../shared/api';
import type { AppContext } from '../context';
import { changes, transaction } from '../db';
import { badRequest, HttpError, invalid } from '../http';
import { readDataFile } from '../projects/items';
import type { LoadedProject } from '../projects/loader';
import { getTask, recordEvent } from './records';

/**
 * Add items from the data file that are not in the database yet, matched by id.
 * Existing items are never overwritten. Broken items are skipped with a reason.
 */
export function importItems(ctx: AppContext, project: LoadedProject, actorId: string): ImportResult {
  const { entries, problems, fileError } = readDataFile(project);
  if (fileError) throw new HttpError(422, 'bad_data_file', `The data file cannot be read: ${fileError}`);

  return transaction(ctx.db, () => {
    const insert = ctx.db.prepare(
      'INSERT OR IGNORE INTO items (project_id, id, data, imported_at) VALUES (:project, :id, :data, :now)',
    );
    const now = ctx.now();
    const importedIds: string[] = [];
    for (const entry of entries) {
      const result = insert.run({ project: project.id, id: entry.id, data: JSON.stringify(entry.data), now });
      if (changes(result)) importedIds.push(entry.id);
    }
    if (importedIds.length) {
      recordEvent(ctx, {
        projectId: project.id,
        taskId: null,
        actorId,
        type: 'imported',
        detail: { count: importedIds.length, itemIds: importedIds },
      });
    }
    return { imported: importedIds.length, alreadyImported: entries.length - importedIds.length, problems };
  });
}

/** One task per imported item that has none yet. New tasks start unassigned. */
export function createTasks(ctx: AppContext, project: LoadedProject, actorId: string): CreateTasksResult {
  return transaction(ctx.db, () => {
    const items = ctx.db
      .prepare(
        `SELECT i.id FROM items i
           LEFT JOIN tasks t ON t.project_id = i.project_id AND t.item_id = i.id
          WHERE i.project_id = ? AND t.id IS NULL
          ORDER BY i.rowid`,
      )
      .all(project.id) as { id: string }[];
    const insert = ctx.db.prepare(
      `INSERT INTO tasks (project_id, item_id, status, definition_version, created_at, updated_at)
       VALUES (:project, :item, 'unassigned', :version, :now, :now)`,
    );
    for (const item of items) {
      const now = ctx.now();
      const { lastInsertRowid } = insert.run({ project: project.id, item: item.id, version: project.version, now });
      recordEvent(ctx, {
        projectId: project.id,
        taskId: Number(lastInsertRowid),
        actorId,
        type: 'created',
        from: null,
        to: 'unassigned',
        detail: { itemId: item.id },
      });
    }
    return { created: items.length };
  });
}

/** Read and check the body of an assign request. */
export function parseAssignRequest(body: unknown): { taskIds: number[]; workerId: string } {
  const { taskIds, workerId } = (body ?? {}) as { taskIds?: unknown; workerId?: unknown };
  if (typeof workerId !== 'string') throw badRequest('Send { "taskIds": [...], "workerId": "<id>" }');
  if (!Array.isArray(taskIds) || taskIds.length === 0 || !taskIds.every((id) => Number.isInteger(id) && id > 0)) {
    throw badRequest('taskIds must be a non-empty list of task numbers');
  }
  return { taskIds: [...new Set(taskIds as number[])], workerId };
}

/**
 * Assign tasks to a worker, or move them to another worker. Only tasks that
 * were never submitted can move; once submitted, a task stays with its worker
 * (also while it is returned for rework). The rest are listed with a reason.
 */
export function assignTasks(
  ctx: AppContext,
  project: LoadedProject,
  taskIds: number[],
  workerId: string,
  actorId: string,
): AssignResult {
  if (project.roles.get(workerId) !== 'worker') {
    throw invalid(`"${workerId}" is not a worker on this project`, [{ path: ['workerId'], message: 'not a worker on this project' }]);
  }
  const nameOf = (id: string | null) => (id ? (ctx.registry.usersById.get(id)?.name ?? id) : 'nobody');

  return transaction(ctx.db, () => {
    const update = ctx.db.prepare(
      `UPDATE tasks SET worker_id = :worker, status = 'assigned', updated_at = :now
        WHERE project_id = :project AND id = :task
          AND (status = 'unassigned' OR (status = 'assigned' AND submit_count = 0))`,
    );
    const result: AssignResult = { assigned: [], skipped: [] };
    for (const taskId of taskIds) {
      const before = getTask(ctx, project.id, taskId);
      if (!before) {
        result.skipped.push({ taskId, reason: 'there is no such task in this project' });
        continue;
      }
      if (before.worker_id === workerId && before.status === 'assigned') {
        result.skipped.push({ taskId, reason: `already assigned to ${nameOf(workerId)}` });
        continue;
      }
      if (changes(update.run({ worker: workerId, now: ctx.now(), project: project.id, task: taskId })) === 0) {
        result.skipped.push({
          taskId,
          reason: `already submitted by ${nameOf(before.worker_id)}, so it stays with them`,
        });
        continue;
      }
      recordEvent(ctx, {
        projectId: project.id,
        taskId,
        actorId,
        type: before.status === 'unassigned' ? 'assigned' : 'reassigned',
        from: before.status,
        to: 'assigned',
        detail: { workerId, previousWorkerId: before.worker_id },
      });
      result.assigned.push(taskId);
    }
    return result;
  });
}
