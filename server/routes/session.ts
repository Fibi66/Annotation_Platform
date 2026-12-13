import { randomBytes } from 'node:crypto';
import { Router, type Response } from 'express';
import type { SessionResponse, SignInRequest, User } from '../../shared/api';
import {
  hashPassword,
  LONG_SESSION_MS,
  makeSessionToken,
  readCookie,
  SESSION_COOKIE,
  SHORT_SESSION_MS,
  sessionUser,
  SignInThrottle,
  verifyPassword,
} from '../auth';
import type { AppContext } from '../context';
import { badRequest, HttpError } from '../http';
import { membershipsOf } from '../projects/registry';

const cookieOptions = { httpOnly: true, sameSite: 'lax', path: '/' } as const;

function setSessionCookie(ctx: AppContext, res: Response, user: User, remember: boolean): void {
  const lifetime = remember ? LONG_SESSION_MS : SHORT_SESSION_MS;
  res.cookie(SESSION_COOKIE, makeSessionToken(ctx, user.id, lifetime), {
    ...cookieOptions,
    // Without maxAge the browser drops the cookie when it closes.
    ...(remember ? { maxAge: lifetime } : {}),
  });
}

function parseSignIn(body: unknown): SignInRequest {
  const b = (body ?? {}) as Partial<Record<keyof SignInRequest, unknown>>;
  if (typeof b.email !== 'string' || typeof b.password !== 'string' || (b.remember !== undefined && typeof b.remember !== 'boolean')) {
    throw badRequest('Send { "email": "...", "password": "...", "remember": true or false }');
  }
  return { email: b.email, password: b.password, remember: b.remember };
}

export function sessionRoutes(ctx: AppContext): Router {
  const router = Router();
  const throttle = new SignInThrottle();
  // Unknown emails are checked against this, so they take as long as known ones.
  let decoy: Promise<string> | undefined;

  router.get('/api/session', (req, res) => {
    const user = sessionUser(ctx, req) ?? null;
    // A cookie that no longer signs anyone in (expired, or the password changed) is removed.
    if (!user && readCookie(req.headers.cookie, SESSION_COOKIE) !== undefined) res.clearCookie(SESSION_COOKIE, cookieOptions);
    const isAdmin = user ? membershipsOf(ctx.registry, user.id).some((m) => m.role === 'admin') : false;
    const body: SessionResponse = { user, failures: isAdmin ? ctx.registry.failures : [] };
    res.json(body);
  });

  router.post('/api/session', async (req, res) => {
    const { email, password, remember } = parseSignIn(req.body);
    const key = email.trim().toLowerCase();
    const wait = throttle.lockedFor(key, ctx.now());
    if (wait > 0) {
      const minutes = Math.ceil(wait / 60_000);
      throw new HttpError(429, 'too_many_attempts', `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`);
    }
    const id = ctx.registry.idsByEmail.get(key);
    const hash = id ? ctx.registry.passwordHashes.get(id) : undefined;
    const ok = hash ? await verifyPassword(password, hash) : await verifyPassword(password, await (decoy ??= hashPassword(randomBytes(16).toString('hex'))));
    const user = id ? ctx.registry.usersById.get(id) : undefined;
    if (!ok || !hash || !user) {
      throttle.fail(key, ctx.now());
      throw new HttpError(401, 'bad_credentials', 'Email or password is incorrect.');
    }
    throttle.succeed(key);
    setSessionCookie(ctx, res, user, remember ?? false);
    res.json({ user });
  });

  router.delete('/api/session', (_req, res) => {
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  });

  return router;
}
