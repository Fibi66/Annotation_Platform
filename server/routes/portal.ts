import { Router } from 'express';
import { modalityOf, type PortalProject, type PortalResponse, type PortalTodo, type Role, type TaskStatus } from '../../shared/api';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import type { LoadedProject } from '../projects/loader';
import { getOverview } from '../services/stats';

/** The counts on a portal card: my work as a worker, the queue as a reviewer, progress as an admin. */
function todoFor(ctx: AppContext, project: LoadedProject, userId: string, role: Role): PortalTodo {
  if (role === 'admin') {
    const overview = getOverview(ctx, project);
    return {
      role,
      passed: overview.counts.passed,
      total: overview.total,
      notImported: overview.data.notImported,
      unassigned: overview.counts.unassigned,
    };
  }
  const rows = ctx.db
    .prepare(
      `SELECT status, count(*) AS n FROM tasks
        WHERE project_id = :project AND (:worker IS NULL OR worker_id = :worker) GROUP BY status`,
    )
    .all({ project: project.id, worker: role === 'worker' ? userId : null }) as { status: TaskStatus; n: number }[];
  const count = (status: TaskStatus) => rows.find((r) => r.status === status)?.n ?? 0;
  return role === 'worker' ? { role, toDo: count('assigned'), returned: count('returned') } : { role, waiting: count('submitted') };
}

export function portalRoutes(ctx: AppContext): Router {
  const router = Router();

  /** The unified portal: every project I am in, with my role and what is waiting for me. */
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
    const body: PortalResponse = { user, projects };
    res.json(body);
  });

  return router;
}
