import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from './helpers';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());

describe('portal and project access', () => {
  it('lists my projects with my role in each', async () => {
    const ada = await server.as('ada')('GET', '/api/portal');
    expect(ada.status).toBe(200);
    expect(ada.body.projects).toContainEqual(
      expect.objectContaining({ id: 'code-correctness', name: 'Code correctness', role: 'admin', modality: 'code' }),
    );
    const mia = await server.as('mia')('GET', '/api/portal');
    expect(mia.body.projects).toContainEqual(expect.objectContaining({ id: 'code-correctness', role: 'worker' }));
  });

  it('shows memberships on the sign-in list', async () => {
    const res = await server.as()('GET', '/api/session');
    const kai = res.body.users.find((u: { id: string }) => u.id === 'kai');
    expect(kai.memberships).toContainEqual({ projectId: 'code-correctness', projectName: 'Code correctness', role: 'reviewer' });
  });

  it('gives members the definition, the version and their role', async () => {
    const res = await server.as('kai')('GET', '/api/projects/code-correctness');
    expect(res.status).toBe(200);
    expect(res.body.role).toBe('reviewer');
    expect(res.body.project.version).toMatch(/^[0-9a-f]{12}$/);
    expect(res.body.project.definition.controls.map((c: { name: string }) => c.name)).toEqual(['verdict', 'reason']);
  });

  it('refuses people who are not members', async () => {
    const res = await server.as('sam')('GET', '/api/projects/code-correctness');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: { code: 'forbidden', message: 'You are not a member of this project' } });
  });

  it('answers 404 for a project that is not loaded', async () => {
    const res = await server.as('ada')('GET', '/api/projects/nope');
    expect(res.status).toBe(404);
  });

  it('needs sign-in', async () => {
    const res = await server.as()('GET', '/api/projects/code-correctness');
    expect(res.status).toBe(401);
  });
});
