import { Router } from 'express';
import { annotationJsonSchema, rulesBeyondJsonSchema } from '../../shared/annotation/schema';
import { TASK_STATUSES, type DefinitionResponse, type TaskListResponse, type TaskStatus } from '../../shared/api';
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

  router.get(`${base}/definition`, ...admin, (_req, res) => {
    const project = currentProject(res);
    const body: DefinitionResponse = {
      file: project.file,
      yaml: project.yaml,
      version: project.version,
      jsonSchema: annotationJsonSchema(project.definition, project.annotationSchema, project.version),
      rules: rulesBeyondJsonSchema(project.definition),
    };
    res.json(body);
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
      workers: project.definition.members.worker.map((id) => ({ id, name: ctx.registry.usersById.get(id)?.name ?? id })),
    };
    res.json(body);
  });

  router.post(`${base}/assign`, ...admin, (req, res) => {
    const { taskIds, workerId } = parseAssignRequest(req.body);
    res.json(assignTasks(ctx, currentProject(res), taskIds, workerId, currentUser(res).id));
  });

  return router;
}
