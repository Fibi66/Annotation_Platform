import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from './helpers';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());

describe('sign-in', () => {
  it('lists the users when nobody is signed in', async () => {
    const res = await server.as()('GET', '/api/session');
    expect(res.status).toBe(200);
    expect(res.body.user).toBeNull();
    expect(res.body.users.map((u: { id: string }) => u.id)).toEqual(['ada', 'sam', 'wen', 'lin', 'kai', 'mia']);
  });

  it('signs in an existing user with an httpOnly cookie', async () => {
    const res = await server.as()('POST', '/api/session', { userId: 'ada' });
    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: 'ada', name: 'Ada Park' });
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^uid=ada;/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it('returns the signed-in user from the cookie', async () => {
    const res = await server.as('ada')('GET', '/api/session');
    expect(res.body.user).toEqual({ id: 'ada', name: 'Ada Park' });
  });

  it('rejects a user that does not exist', async () => {
    const res = await server.as()('POST', '/api/session', { userId: 'nobody' });
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'There is no user "nobody"' } });
  });

  it('rejects a malformed sign-in request', async () => {
    const res = await server.as()('POST', '/api/session', { user: 'ada' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('bad_request');
  });

  it('treats an unknown cookie as signed out', async () => {
    const res = await server.as('mallory')('GET', '/api/session');
    expect(res.body.user).toBeNull();
  });

  it('returns 401 in the common error format for signed-in endpoints', async () => {
    const res = await server.as()('GET', '/api/portal');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: { code: 'unauthorized', message: 'Sign in first' } });
  });

  it('signs out by clearing the cookie', async () => {
    const res = await server.as('ada')('DELETE', '/api/session');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/^uid=;/);
  });

  it('answers unknown API paths with a JSON 404', async () => {
    const res = await server.as('ada')('GET', '/api/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('rejects request bodies over 1 MB', async () => {
    const res = await server.as('ada')('POST', '/api/session', { userId: 'x'.repeat(1_100_000) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('too_large');
  });
});
