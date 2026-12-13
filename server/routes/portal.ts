import { Router } from 'express';
import { modalityOf, type PortalProject, type PortalResponse, type PortalTodo, type Role, type TaskStatus } from '../../shared/api';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import type { LoadedProject } from '../projects/loader';
import { nextReview } from '../services/review';
import { getOverview } from '../services/stats';
import { nextTaskFor } from '../services/work';

/**
 * The counts beside a project in the sidebar and on Home: my work as a worker,
 * the queue and my reviews as a reviewer, setup and progress as an admin.
 */
function todoFor(ctx: AppContext, project: LoadedProject, userId: string, role: Role): PortalTodo {
  if (role === 'admin') {
    const overview = getOverview(ctx, project);
    return {
      role,
      passed: overview.counts.passed,
      total: overview.total,
      notImported: overview.data.notImported,
      unassigned: overview.counts.unassigned,
      inReview: overview.counts.submitted,
      returned: overview.counts.returned,
      imported: overview.data.imported,
      withoutTask: overview.data.withoutTask,
    };
  }
  if (role === 'reviewer') {
    const waiting = ctx.db
      .prepare(`SELECT count(*) AS n FROM tasks WHERE project_id = ? AND status = 'submitted'`)
      .get(project.id) as { n: number };
    const reviewed = ctx.db
      .prepare(
        `SELECT count(*) AS n FROM reviews r JOIN tasks t ON t.id = r.task_id
          WHERE t.project_id = ? AND r.reviewer_id = ?`,
      )
      .get(project.id, userId) as { n: number };
    return { role, waiting: waiting.n, reviewed: reviewed.n, next: nextReview(ctx, project.id) };
  }
  const rows = ctx.db
    .prepare('SELECT status, count(*) AS n FROM tasks WHERE project_id = ? AND worker_id = ? GROUP BY status')
    .all(project.id, userId) as { status: TaskStatus; n: number }[];
  const count = (status: TaskStatus) => rows.find((r) => r.status === status)?.n ?? 0;
  return {
    role,
    toDo: count('assigned'),
    returned: count('returned'),
    inReview: count('submitted'),
    passed: count('passed'),
    next: nextTaskFor(ctx, project.id, userId),
  };
}

export function portalRoutes(ctx: AppContext): Router {
  const router = Router();

  /** The unified portal: every project I am in, by name, with my role and what is waiting for me. */
  router.get('/api/portal', requireUser(ctx), (_req, res) => {
    const user = currentUser(res);
    const projects: PortalProject[] = [];
    for (const project of ctx.registry.projects.values()) {
      const role = project.roles.get(user.id);
      if (!role) continue;
      const def = project.definition;
      projects.push({
        id: project.id,
        name: def.name,
        description: def.description,
        role,
        modality: modalityOf(def),
        todo: todoFor(ctx, project, user.id, role),
      });
    }
    projects.sort((a, b) => a.name.localeCompare(b.name));
    const body: PortalResponse = { user, projects };
    res.json(body);
  });

  return router;
}
