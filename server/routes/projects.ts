import { Router } from 'express';
import type { ProjectResponse } from '../../shared/api';
import { currentProject, currentRole, projectAccess } from '../access';
import { requireUser } from '../auth';
import type { AppContext } from '../context';

export function projectRoutes(ctx: AppContext): Router {
  const router = Router();

  /** The definition the pages lay themselves out from, plus my role. */
  router.get('/api/projects/:pid', requireUser(ctx), projectAccess(ctx), (_req, res) => {
    const project = currentProject(res);
    const body: ProjectResponse = {
      project: { id: project.id, definition: project.definition, version: project.version },
      role: currentRole(res),
    };
    res.json(body);
  });

  return router;
}
