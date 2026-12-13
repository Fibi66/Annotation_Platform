import { Router } from 'express';
import { TASK_STATUSES, type TaskListResponse, type TaskStatus } from '../../shared/api';
import { currentProject, projectAccess } from '../access';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import { badRequest } from '../http';
import { assignTasks, createTasks, importItems, parseAssignRequest } from '../services/admin';
import { getOverview, listTasks } from '../services/stats';

export function adminRoutes(ctx: AppContext): Router {
  const router = Router();
  const admin = [requireUser(ctx), projectAccess(ctx, 'admin')];
  const base = '/api/projects/:pid/admin';

  router.get(`${base}/overview`, ...admin, (_req, res) => {
    res.json(getOverview(ctx, currentProject(res)));
  });

  router.post(`${base}/import`, ...admin, (_req, res) => {
    res.json(importItems(ctx, currentProject(res), currentUser(res).id));
  });

  router.post(`${base}/tasks`, ...admin, (_req, res) => {
    res.json(createTasks(ctx, currentProject(res), currentUser(res).id));
  });

  router.get(`${base}/tasks`, ...admin, (req, res) => {
    const project = currentProject(res);
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const workerId = typeof req.query.worker === 'string' && req.query.worker ? req.query.worker : undefined;
    if (status && !TASK_STATUSES.includes(status as TaskStatus)) {
      throw badRequest(`status must be one of ${TASK_STATUSES.join(', ')}`);
    }
    const body: TaskListResponse = {
      tasks: listTasks(ctx, project, { status: status as TaskStatus | undefined, workerId }),
      workers: project.definition.members.worker.map((id) => ctx.registry.usersById.get(id) ?? { id, name: id }),
    };
    res.json(body);
  });

  router.post(`${base}/assign`, ...admin, (req, res) => {
    const { taskIds, workerId } = parseAssignRequest(req.body);
    res.json(assignTasks(ctx, currentProject(res), taskIds, workerId, currentUser(res).id));
  });

  return router;
}
