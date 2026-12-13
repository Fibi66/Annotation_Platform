import { Router } from 'express';
import type { SessionResponse, UserSummary } from '../../shared/api';
import { SESSION_COOKIE, sessionUser } from '../auth';
import type { AppContext } from '../context';
import { badRequest, notFound } from '../http';
import { membershipsOf } from '../projects/registry';

export function sessionRoutes(ctx: AppContext): Router {
  const router = Router();

  router.get('/api/session', (req, res) => {
    const user = sessionUser(ctx, req) ?? null;
    const users: UserSummary[] = ctx.registry.users.map((u) => ({ ...u, memberships: membershipsOf(ctx.registry, u.id) }));
    const body: SessionResponse = { user, users, failures: ctx.registry.failures };
    res.json(body);
  });

  router.post('/api/session', (req, res) => {
    const userId = (req.body as { userId?: unknown } | undefined)?.userId;
    if (typeof userId !== 'string') throw badRequest('Send { "userId": "<id>" }');
    const user = ctx.registry.usersById.get(userId);
    if (!user) throw notFound(`There is no user "${userId}"`);
    res.cookie(SESSION_COOKIE, user.id, { httpOnly: true, sameSite: 'lax', path: '/' });
    res.json({ user });
  });

  router.delete('/api/session', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.status(204).end();
  });

  return router;
}
