import { Router } from 'express';
import { modalityOf, type PortalProject, type PortalResponse } from '../../shared/api';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';

export function portalRoutes(ctx: AppContext): Router {
  const router = Router();

  /** The unified portal: every project I am in, with my role. */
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
      });
    }
    const body: PortalResponse = { user, projects };
    res.json(body);
  });

  return router;
}
