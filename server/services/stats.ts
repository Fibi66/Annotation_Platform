// Read-only queries for the admin pages.
import { TASK_STATUSES, type Overview, type TaskRow, type TaskStatus, type WorkerStats } from '../../shared/api';
import type { AppContext } from '../context';
import { missingMedia, readDataFile } from '../projects/items';
import type { LoadedProject } from '../projects/loader';
import type { TaskRecord } from './records';

const rate = (part: number, whole: number) => (whole ? part / whole : null);

/**
 * Progress = passed tasks / all tasks. Pass rate = pass decisions / all review
 * decisions, for the project and per worker (a submitted task never changes
 * worker, so grouping reviews by the task's worker is exact).
 */
export function getOverview(ctx: AppContext, project: LoadedProject): Overview {
  const counts = Object.fromEntries(TASK_STATUSES.map((s) => [s, 0])) as Record<TaskStatus, number>;
  const statusRows = ctx.db
    .prepare('SELECT status, count(*) AS n FROM tasks WHERE project_id = ? GROUP BY status')
    .all(project.id) as { status: TaskStatus; n: number }[];
  for (const row of statusRows) counts[row.status] = row.n;
  const total = statusRows.reduce((sum, r) => sum + r.n, 0);

  const reviewRows = ctx.db
    .prepare(
      `SELECT t.worker_id AS worker, count(*) AS n, sum(r.decision = 'pass') AS passed
         FROM reviews r JOIN tasks t ON t.id = r.task_id
        WHERE t.project_id = ?
        GROUP BY t.worker_id`,
    )
    .all(project.id) as { worker: string; n: number; passed: number }[];
  const reviews = reviewRows.reduce((sum, r) => sum + r.n, 0);
  const passed = reviewRows.reduce((sum, r) => sum + r.passed, 0);

  const perWorker = ctx.db
    .prepare(
      `SELECT worker_id AS worker, status, count(*) AS n FROM tasks
        WHERE project_id = ? AND worker_id IS NOT NULL GROUP BY worker_id, status`,
    )
    .all(project.id) as { worker: string; status: TaskStatus; n: number }[];
  const workerIds = new Set([...project.definition.members.worker, ...perWorker.map((r) => r.worker)]);
  const workers: WorkerStats[] = [...workerIds].map((id) => {
    const mine = perWorker.filter((r) => r.worker === id);
    const count = (status: TaskStatus) => mine.find((r) => r.status === status)?.n ?? 0;
    const review = reviewRows.find((r) => r.worker === id);
    return {
      id,
      name: ctx.registry.usersById.get(id)?.name ?? id,
      assigned: mine.reduce((sum, r) => sum + r.n, 0),
      waiting: count('submitted'),
      returned: count('returned'),
      passed: count('passed'),
      reviews: review?.n ?? 0,
      passRate: rate(review?.passed ?? 0, review?.n ?? 0),
    };
  });

  const file = readDataFile(project);
  const importedIds = new Set(
    (ctx.db.prepare('SELECT id FROM items WHERE project_id = ?').all(project.id) as { id: string }[]).map((r) => r.id),
  );
  const { n: withoutTask } = ctx.db
    .prepare(
      `SELECT count(*) AS n FROM items i
         LEFT JOIN tasks t ON t.project_id = i.project_id AND t.item_id = i.id
        WHERE i.project_id = ? AND t.id IS NULL`,
    )
    .get(project.id) as { n: number };

  return {
    total,
    counts,
    progress: rate(counts.passed, total),
    reviews,
    passRate: rate(passed, reviews),
    workers,
    data: {
      file: project.definition.data.file,
      inFile: file.entries.length,
      imported: importedIds.size,
      notImported: file.entries.filter((e) => !importedIds.has(e.id)).length,
      problems: file.problems.length,
      withoutTask,
      fileError: file.fileError,
    },
  };
}

export function listTasks(
  ctx: AppContext,
  project: LoadedProject,
  filter: { status?: TaskStatus; workerId?: string } = {},
): TaskRow[] {
  const rows = ctx.db
    .prepare(
      `SELECT t.*, i.data AS item_data FROM tasks t
         JOIN items i ON i.project_id = t.project_id AND i.id = t.item_id
        WHERE t.project_id = :project
          AND (:status IS NULL OR t.status = :status)
          AND (:worker IS NULL OR t.worker_id = :worker)
        ORDER BY t.id`,
    )
    .all({ project: project.id, status: filter.status ?? null, worker: filter.workerId ?? null }) as unknown as (TaskRecord & {
    item_data: string;
  })[];
  return rows.map((row) => ({
    id: row.id,
    itemId: row.item_id,
    status: row.status,
    workerId: row.worker_id,
    workerName: row.worker_id ? (ctx.registry.usersById.get(row.worker_id)?.name ?? row.worker_id) : null,
    round: row.submit_count,
    updatedAt: row.updated_at,
    mediaMissing: missingMedia(project, JSON.parse(row.item_data) as Record<string, unknown>).length > 0,
  }));
}
