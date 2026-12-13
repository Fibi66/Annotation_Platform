import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FAILURE_WINDOW_MS, hashPassword, makeSessionToken, MAX_FAILURES, SESSION_COOKIE, verifyPassword } from '../server/auth';
import { loadUsers } from '../server/projects/users';
import { client, makeProjects, REPO_PROJECTS, startServer, type TestServer } from './helpers';

const PASSWORD = 'correct horse battery';

/** A projects folder whose users.yaml has known passwords. Kai has none. */
async function projectsWithPasswords(): Promise<string> {
  const dir = makeProjects({});
  const hash = await hashPassword(PASSWORD);
  writeFileSync(
    path.join(dir, 'users.yaml'),
    [
      'users:',
      `  - { id: ada, name: Ada Park, email: ada@example.com, password: "${hash}" }`,
      `  - { id: sam, name: Sam Rivera, email: Sam@Example.com, password: "${hash}" }`,
      '  - { id: kai, name: Kai Novak, email: kai@example.com }',
      '',
    ].join('\n'),
  );
  return dir;
}

let server: TestServer;
beforeAll(async () => {
  server = await startServer(await projectsWithPasswords());
});
afterAll(() => server.close());

const signIn = (body: unknown) => server.as()('POST', '/api/session', body);
const cookieFrom = (setCookie: string | null) => (setCookie ?? '').split(';')[0];

describe('passwords', () => {
  it('hashes with a fresh salt and checks the hash', async () => {
    const a = await hashPassword('secret one');
    const b = await hashPassword('secret one');
    expect(a).toMatch(/^\$scrypt\$ln=15,r=8,p=1\$/);
    expect(a).not.toBe(b);
    expect(await verifyPassword('secret one', a)).toBe(true);
    expect(await verifyPassword('secret two', a)).toBe(false);
    expect(await verifyPassword('secret one', 'not a hash')).toBe(false);
  });

  it('gives every sample account in the repo a password', () => {
    const accounts = loadUsers(path.join(REPO_PROJECTS, 'users.yaml'));
    expect(accounts.length).toBeGreaterThan(0);
    for (const account of accounts) expect(account.password, account.id).toMatch(/^\$scrypt\$/);
  });
});

describe('signing in', () => {
  it('says nobody is signed in, without listing the users', async () => {
    const res = await server.as()('GET', '/api/session');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: null, failures: [] });
  });

  it('signs in with email and password, with a cookie that ends with the browser', async () => {
    const res = await signIn({ email: 'ada@example.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'ada', name: 'Ada Park', email: 'ada@example.com' });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(new RegExp(`^${SESSION_COOKIE}=[\\w-]+\\.[\\w-]+;`));
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).not.toMatch(/Max-Age|Expires/i);

    const me = await client(server.base, cookieFrom(setCookie))('GET', '/api/session');
    expect(me.body.user).toEqual({ id: 'ada', name: 'Ada Park', email: 'ada@example.com' });
  });

  it('keeps the session for 30 days when asked', async () => {
    const res = await signIn({ email: 'ada@example.com', password: PASSWORD, remember: true });
    expect(res.headers.get('set-cookie')).toMatch(/Max-Age=2592000/);
  });

  it('ignores case and spaces around the email', async () => {
    const res = await signIn({ email: '  sam@EXAMPLE.com ', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe('sam');
  });

  it('answers a wrong password and an unknown email the same way', async () => {
    const wrong = await signIn({ email: 'ada@example.com', password: 'nope nope' });
    const unknown = await signIn({ email: 'nobody@example.com', password: PASSWORD });
    for (const res of [wrong, unknown]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ error: { code: 'bad_credentials', message: 'Email or password is incorrect.' } });
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('does not sign in a user who has no password yet', async () => {
    const res = await signIn({ email: 'kai@example.com', password: '' });
    expect(res.status).toBe(401);
  });

  it('rejects a malformed request', async () => {
    for (const body of [{ email: 'ada@example.com' }, { userId: 'ada' }, { email: 'ada@example.com', password: PASSWORD, remember: 'yes' }]) {
      const res = await signIn(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('bad_request');
    }
  });

  it(`locks an email for a while after ${MAX_FAILURES} wrong passwords`, async () => {
    const realNow = server.ctx.now;
    const start = realNow();
    try {
      server.ctx.now = () => start;
      for (let i = 0; i < MAX_FAILURES; i++) expect((await signIn({ email: 'sam@example.com', password: `wrong ${i}` })).status).toBe(401);
      const locked = await signIn({ email: 'sam@example.com', password: PASSWORD });
      expect(locked.status).toBe(429);
      expect(locked.body.error).toEqual({ code: 'too_many_attempts', message: 'Too many failed attempts. Try again in 10 minutes.' });
      // Other emails are not affected.
      expect((await signIn({ email: 'ada@example.com', password: PASSWORD })).status).toBe(200);

      server.ctx.now = () => start + FAILURE_WINDOW_MS;
      expect((await signIn({ email: 'sam@example.com', password: PASSWORD })).status).toBe(200);
    } finally {
      server.ctx.now = realNow;
    }
  });
});

describe('sessions', () => {
  const me = async (cookie: string) => (await client(server.base, cookie)('GET', '/api/session')).body.user?.id ?? null;
  const token = (userId: string, lifetime = 60_000) => makeSessionToken(server.ctx, userId, lifetime);

  it('accepts a cookie the server signed', async () => {
    expect(await me(`${SESSION_COOKIE}=${token('ada')}`)).toBe('ada');
  });

  it('refuses a changed, forged or expired cookie', async () => {
    const good = token('ada');
    const [data, signature] = good.split('.');
    const asSam = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(data, 'base64url').toString()), uid: 'sam' })).toString('base64url');
    const otherSecret = makeSessionToken({ ...server.ctx, secret: randomBytes(32) }, 'ada', 60_000);
    for (const bad of [`${asSam}.${signature}`, otherSecret, `${good}x`, 'ada', token('ada', -1)]) {
      expect(await me(`${SESSION_COOKIE}=${bad}`), bad).toBeNull();
    }
    const expired = await client(server.base, `${SESSION_COOKIE}=${token('ada', -1)}`)('GET', '/api/session');
    expect(expired.headers.get('set-cookie')).toMatch(new RegExp(`^${SESSION_COOKIE}=;`));
  });

  it('ends the sessions of a user whose password changed', async () => {
    const cookie = `${SESSION_COOKIE}=${token('ada')}`;
    const hashes = server.ctx.registry.passwordHashes;
    const old = hashes.get('ada')!;
    try {
      hashes.set('ada', await hashPassword('a brand new password'));
      expect(await me(cookie)).toBeNull();
    } finally {
      hashes.set('ada', old);
    }
    expect(await me(cookie)).toBe('ada');
  });

  it('signs out by clearing the cookie', async () => {
    const res = await server.as('ada')('DELETE', '/api/session');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(new RegExp(`^${SESSION_COOKIE}=;.*Expires=Thu, 01 Jan 1970`));
  });

  it('returns 401 in the common error format for signed-in endpoints', async () => {
    const res = await server.as()('GET', '/api/portal');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'unauthorized', message: 'Sign in first' } });
  });

  it('answers unknown API paths with a JSON 404', async () => {
    const res = await server.as('ada')('GET', '/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('rejects request bodies over 1 MB', async () => {
    const res = await signIn({ email: 'ada@example.com', password: 'x'.repeat(1_100_000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('too_large');
  });
});

describe('what the pages get', () => {
  let repo: TestServer;
  beforeAll(async () => {
    repo = await startServer();
  });
  afterAll(() => repo.close());

  it('never sends a password hash', async () => {
    const responses = [
      await repo.as('ada')('GET', '/api/session'),
      await repo.as('ada')('GET', '/api/portal'),
      await repo.as('ada')('GET', '/api/projects/street-objects'),
      await repo.as('ada')('GET', '/api/projects/street-objects/admin/tasks'),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toMatch(/scrypt|password/i);
    }
  });

  it('lists the project members with their roles', async () => {
    const res = await repo.as('wen')('GET', '/api/projects/street-objects');
    expect(res.body.members).toContainEqual({ id: 'ada', name: 'Ada Park', role: 'admin' });
    expect(res.body.members).toContainEqual({ id: 'wen', name: 'Wen Li', role: 'worker' });
  });
});
