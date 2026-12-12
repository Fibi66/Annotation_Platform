import type { Request, RequestHandler, Response } from 'express';
import type { User } from '../shared/api';
import type { AppContext } from './context';
import { unauthorized } from './http';

export const SESSION_COOKIE = 'uid';

export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** The signed-in user, or undefined. Signing in is just picking a name: there are no passwords. */
export function sessionUser(ctx: AppContext, req: Request): User | undefined {
  const id = readCookie(req.headers.cookie, SESSION_COOKIE);
  return id ? ctx.registry.usersById.get(id) : undefined;
}

export function requireUser(ctx: AppContext): RequestHandler {
  return (req, res, next) => {
    const user = sessionUser(ctx, req);
    if (!user) throw unauthorized();
    res.locals.user = user;
    next();
  };
}

export function currentUser(res: Response): User {
  return res.locals.user as User;
}
