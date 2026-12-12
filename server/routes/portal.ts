import { Router } from 'express';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';

export function portalRoutes(ctx: AppContext): Router {
  const router = Router();

  router.get('/api/portal', requireUser(ctx), (_req, res) => {
    res.json({ user: currentUser(res), projects: [] });
  });

  return router;
}
