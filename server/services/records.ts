// Row types and small queries shared by the services.
import type { TaskStatus } from '../../shared/api';
import type { AppContext } from '../context';

export interface TaskRecord {
  id: number;
  project_id: string;
  item_id: string;
  status: TaskStatus;
  worker_id: string | null;
  submit_count: number;
  definition_version: string;
  created_at: number;
  updated_at: number;
}

export interface ItemRecord {
  project_id: string;
  id: string;
  data: string;
  imported_at: number;
}

export type EventType = 'imported' | 'created' | 'assigned' | 'reassigned' | 'submitted' | 'passed' | 'returned';

export function getTask(ctx: AppContext, projectId: string, taskId: number): TaskRecord | undefined {
  return ctx.db.prepare('SELECT * FROM tasks WHERE project_id = ? AND id = ?').get(projectId, taskId) as TaskRecord | undefined;
}

export function getItemData(ctx: AppContext, projectId: string, itemId: string): Record<string, unknown> {
  const row = ctx.db.prepare('SELECT data FROM items WHERE project_id = ? AND id = ?').get(projectId, itemId) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Record<string, unknown>) : {};
}

/** Every state change writes one of these, in the same transaction as the change. */
export function recordEvent(
  ctx: AppContext,
  event: {
    projectId: string;
    taskId: number | null;
    actorId: string;
    type: EventType;
    from?: TaskStatus | null;
    to?: TaskStatus | null;
    detail?: unknown;
  },
): void {
  ctx.db
    .prepare(
      `INSERT INTO events (project_id, task_id, actor_id, type, from_status, to_status, detail, created_at)
       VALUES (:project, :task, :actor, :type, :from, :to, :detail, :now)`,
    )
    .run({
      project: event.projectId,
      task: event.taskId,
      actor: event.actorId,
      type: event.type,
      from: event.from ?? null,
      to: event.to ?? null,
      detail: event.detail === undefined ? null : JSON.stringify(event.detail),
      now: ctx.now(),
    });
}
