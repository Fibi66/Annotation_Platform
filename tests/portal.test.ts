import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from './helpers';

let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('portal to-do counts', () => {
  it('counts per project, by the role the person has there', async () => {
    const s = (server = await startServer());
    const ada = s.as('ada');
    // Audio project: tasks 1-6. sam is a worker there, wen the reviewer.
    await ada('POST', '/api/projects/call-transcripts/admin/import');
    await ada('POST', '/api/projects/call-transcripts/admin/tasks');
    await ada('POST', '/api/projects/call-transcripts/admin/assign', { taskIds: [1, 2, 3], workerId: 'sam' });
    // Image project: tasks 7-14. wen is a worker there, sam a reviewer.
    await ada('POST', '/api/projects/street-objects/admin/import');
    await ada('POST', '/api/projects/street-objects/admin/tasks');
    await ada('POST', '/api/projects/street-objects/admin/assign', { taskIds: [7, 8], workerId: 'wen' });

    const turn = { id: 'r1', label: 'caller', start: 0.4, end: 4.99, transcript: 'Hi.' };
    expect((await s.as('sam')('POST', '/api/projects/call-transcripts/work/tasks/1/submit', { seenRound: 0, result: { turns: [turn] } })).status).toBe(200);
    const fail = { round: 1, decision: 'fail', checked: [], comment: 'Mark the other turns too.' };
    expect((await s.as('wen')('POST', '/api/projects/call-transcripts/review/tasks/1', fail)).status).toBe(200);
    const box = { id: 'r1', label: 'person', x: 10, y: 20, width: 30, height: 50 };
    expect((await s.as('wen')('POST', '/api/projects/street-objects/work/tasks/7/submit', { seenRound: 0, result: { objects: [box] } })).status).toBe(200);

    const todo = async (user: string) =>
      Object.fromEntries(((await s.as(user)('GET', '/api/portal')).body.projects as { id: string; todo: unknown }[]).map((p) => [p.id, p.todo]));
    // Only the projects set up here: other folders in projects/ may add more cards.
    expect(await todo('sam')).toMatchObject({
      'call-transcripts': { role: 'worker', toDo: 2, returned: 1 },
      'street-objects': { role: 'reviewer', waiting: 1 },
    });
    expect(await todo('wen')).toMatchObject({
      'call-transcripts': { role: 'reviewer', waiting: 0 },
      'street-objects': { role: 'worker', toDo: 1, returned: 0 },
    });
    expect(await todo('ada')).toMatchObject({
      'call-transcripts': { role: 'admin', passed: 0, total: 6, notImported: 0, unassigned: 3 },
      'code-correctness': { role: 'admin', passed: 0, total: 0, notImported: 8, unassigned: 0 },
      'street-objects': { role: 'admin', passed: 0, total: 8, notImported: 0, unassigned: 6 },
    });
  });

  it('lists the projects by name, not by folder', async () => {
    server = await startServer();
    const names = ((await server.as('ada')('GET', '/api/portal')).body.projects as { name: string }[]).map((p) => p.name);
    // The folders sort as Audio, Code, LLM answer, Image.
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });
});
