import { Router } from 'express';
import { currentProject, currentRole, projectAccess } from '../access';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import { badRequest } from '../http';
import { getTaskDetail } from '../services/tasks';
import { listMyTasks, parseSubmitRequest, submitAnnotation } from '../services/work';

export function taskId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('The task number must be a positive whole number');
  return id;
}

export function workRoutes(ctx: AppContext): Router {
  const router = Router();
  const worker = [requireUser(ctx), projectAccess(ctx, 'worker')];

  /** Any member; what each role may see is checked in getTaskDetail. */
  router.get('/api/projects/:pid/tasks/:tid', requireUser(ctx), projectAccess(ctx), (req, res) => {
    res.json(getTaskDetail(ctx, currentProject(res), taskId(req.params.tid), currentUser(res).id, currentRole(res)));
  });

  router.get('/api/projects/:pid/work/tasks', ...worker, (_req, res) => {
    res.json(listMyTasks(ctx, currentProject(res), currentUser(res).id));
  });

  router.post('/api/projects/:pid/work/tasks/:tid/submit', ...worker, (req, res) => {
    const body = parseSubmitRequest(req.body);
    res.json(submitAnnotation(ctx, currentProject(res), taskId(req.params.tid), currentUser(res).id, body));
  });

  return router;
}
