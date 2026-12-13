import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import type { User } from '../shared/api';
import { PASSWORD_HASH } from '../shared/definition/users';
import type { AppContext } from './context';
import { unauthorized } from './http';

export const SESSION_COOKIE = 'session';
/** Without "keep me signed in" the cookie ends with the browser, and the session after 12 hours at most. */
export const SHORT_SESSION_MS = 12 * 60 * 60 * 1000;
export const LONG_SESSION_MS = 30 * 24 * 60 * 60 * 1000;

// ---- Passwords ----

const COST = { ln: 15, r: 8, p: 1 };
const KEY_LENGTH = 32;

function scryptKey(password: string, salt: Buffer, options: { ln: number; r: number; p: number }): Promise<Buffer> {
  const params: ScryptOptions = { N: 2 ** options.ln, r: options.r, p: options.p, maxmem: 256 * 2 ** options.ln * options.r };
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, params, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** `$scrypt$ln=15,r=8,p=1$<salt>$<key>`, the format users.yaml stores. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptKey(password, salt, COST);
  return `$scrypt$ln=${COST.ln},r=${COST.r},p=${COST.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (!PASSWORD_HASH.test(stored)) return false;
  const [, , settings, salt, key] = stored.split('$');
  const cost = Object.fromEntries(settings.split(',').map((part) => part.split('=')).map(([k, v]) => [k, Number(v)]));
  const expected = Buffer.from(key, 'base64url');
  const actual = await scryptKey(password, Buffer.from(salt, 'base64url'), { ln: cost.ln, r: cost.r, p: cost.p });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ---- Session cookie ----
// A signed token, not a row in the database: `<payload>.<signature>`, both
// base64url. The payload names the user, when the session ends, and a
// fingerprint of the password hash, so a new password ends the old sessions.

interface SessionPayload {
  uid: string;
  exp: number;
  pw: string;
}

const fingerprint = (passwordHash: string) => createHash('sha256').update(passwordHash).digest('base64url').slice(0, 16);
const sign = (secret: Buffer, data: string) => createHmac('sha256', secret).update(data).digest();

export function makeSessionToken(ctx: AppContext, userId: string, lifetimeMs: number): string {
  const payload: SessionPayload = { uid: userId, exp: ctx.now() + lifetimeMs, pw: fingerprint(ctx.registry.passwordHashes.get(userId) ?? '') };
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${data}.${sign(ctx.secret, data).toString('base64url')}`;
}

/** The user a token signs in, or undefined if it is forged, expired, or from before a password change. */
export function readSessionToken(ctx: AppContext, token: string): User | undefined {
  const [data, signature, extra] = token.split('.');
  if (!data || !signature || extra !== undefined) return undefined;
  const given = Buffer.from(signature, 'base64url');
  const expected = sign(ctx.secret, data);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return undefined;
  let payload: SessionPayload;
  try {
    payload = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return undefined;
  }
  if (typeof payload.exp !== 'number' || payload.exp <= ctx.now()) return undefined;
  const hash = ctx.registry.passwordHashes.get(payload.uid);
  if (!hash || payload.pw !== fingerprint(hash)) return undefined;
  return ctx.registry.usersById.get(payload.uid);
}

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

/** The signed-in user, or undefined. */
export function sessionUser(ctx: AppContext, req: Request): User | undefined {
  const token = readCookie(req.headers.cookie, SESSION_COOKIE);
  return token ? readSessionToken(ctx, token) : undefined;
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

// ---- Failed sign-ins ----

export const MAX_FAILURES = 5;
export const FAILURE_WINDOW_MS = 10 * 60 * 1000;

/** Counts wrong passwords per email. After MAX_FAILURES in the window, that email is locked until the window ends. */
export class SignInThrottle {
  private readonly failures = new Map<string, { count: number; since: number }>();

  /** Milliseconds until this email may try again, or 0. */
  lockedFor(email: string, now: number): number {
    const entry = this.failures.get(email);
    if (!entry) return 0;
    if (now - entry.since >= FAILURE_WINDOW_MS) {
      this.failures.delete(email);
      return 0;
    }
    return entry.count >= MAX_FAILURES ? entry.since + FAILURE_WINDOW_MS - now : 0;
  }

  fail(email: string, now: number): void {
    const entry = this.failures.get(email);
    if (!entry || now - entry.since >= FAILURE_WINDOW_MS) this.failures.set(email, { count: 1, since: now });
    else entry.count++;
  }

  succeed(email: string): void {
    this.failures.delete(email);
  }
}
