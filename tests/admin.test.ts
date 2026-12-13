import { appendFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadRegistry } from '../server/projects/registry';
import { photoProjectFiles } from './fixtures';
import { editFile, makeProjects, startServer, type TestServer } from './helpers';

let server: TestServer;
let projectsDir: string;
const ADMIN = '/api/projects/photos/admin';

beforeEach(async () => {
  projectsDir = makeProjects(photoProjectFiles());
  server = await startServer(projectsDir);
});
afterEach(() => server.close());

const ada = () => server.as('ada');

function events(taskId: number | null) {
  return server.ctx.db
    .prepare('SELECT type, from_status AS "from", to_status AS "to", actor_id AS actor FROM events WHERE task_id IS ? ORDER BY id')
    .all(taskId);
}

describe('import', () => {
  it('imports good items and lists the broken ones with reasons', async () => {
    const res = await ada()('POST', `${ADMIN}/import`);
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(2);
    expect(res.body.alreadyImported).toBe(0);
    expect(res.body.problems).toEqual([
      { index: 3, id: 'c', reason: 'file not found: media/missing.jpg' },
      { index: 4, id: 'd', reason: '"../outside.jpg" points outside the project folder' },
      { index: 5, id: 'a', reason: 'the id "a" is also used by item 1' },
      { index: 6, reason: 'missing "id" (text or a number)' },
      { index: 7, id: 'e', reason: 'missing field "image"' },
    ]);
    expect(events(null)).toEqual([{ type: 'imported', from: null, to: null, actor: 'ada' }]);
  });

  it('keeps extra fields as they are', async () => {
    await ada()('POST', `${ADMIN}/import`);
    const row = server.ctx.db.prepare(`SELECT data FROM items WHERE id = 'a'`).get() as { data: string };
    expect(JSON.parse(row.data)).toEqual({ id: 'a', image: 'media/a.jpg', place: 'Main St' });
  });

  it('skips items already imported and never overwrites them', async () => {
    await ada()('POST', `${ADMIN}/import`);
    editFile(path.join(projectsDir, 'photos/data/items.yaml'), 'place: Main St', 'place: Changed');
    const again = await ada()('POST', `${ADMIN}/import`);
    expect(again.body).toMatchObject({ imported: 0, alreadyImported: 2 });
    const row = server.ctx.db.prepare(`SELECT data FROM items WHERE id = 'a'`).get() as { data: string };
    expect(JSON.parse(row.data).place).toBe('Main St');
  });

  it('imports only the new items when the data file grows', async () => {
    await ada()('POST', `${ADMIN}/import`);
    appendFileSync(path.join(projectsDir, 'photos/data/items.yaml'), '- { id: f, image: media/b.jpg }\n');
    const res = await ada()('POST', `${ADMIN}/import`);
    expect(res.body).toMatchObject({ imported: 1, alreadyImported: 2 });
  });

  it('counts items not imported yet on the overview', async () => {
    const before = await ada()('GET', `${ADMIN}/overview`);
    expect(before.body.data).toMatchObject({ inFile: 2, imported: 0, notImported: 2, problems: 5, withoutTask: 0 });
    await ada()('POST', `${ADMIN}/import`);
    const after = await ada()('GET', `${ADMIN}/overview`);
    expect(after.body.data).toMatchObject({ inFile: 2, imported: 2, notImported: 0, withoutTask: 2 });
  });
});

describe('create and assign tasks', () => {
  beforeEach(async () => {
    await ada()('POST', `${ADMIN}/import`);
  });

  it('creates one unassigned task per item, once', async () => {
    expect((await ada()('POST', `${ADMIN}/tasks`)).body).toEqual({ created: 2 });
    expect((await ada()('POST', `${ADMIN}/tasks`)).body).toEqual({ created: 0 });
    const list = await ada()('GET', `${ADMIN}/tasks`);
    expect(list.body.tasks.map((t: { itemId: string; status: string }) => [t.itemId, t.status])).toEqual([
      ['a', 'unassigned'],
      ['b', 'unassigned'],
    ]);
    const version = server.ctx.registry.projects.get('photos')!.version;
    expect(server.ctx.db.prepare('SELECT DISTINCT definition_version AS v FROM tasks').all()).toEqual([{ v: version }]);
    expect(events(1)).toEqual([{ type: 'created', from: null, to: 'unassigned', actor: 'ada' }]);
  });

  it('assigns, reassigns before submission, and records each change', async () => {
    await ada()('POST', `${ADMIN}/tasks`);
    const first = await ada()('POST', `${ADMIN}/assign`, { taskIds: [1, 2], workerId: 'wen' });
    expect(first.body).toEqual({ assigned: [1, 2], skipped: [] });

    const moved = await ada()('POST', `${ADMIN}/assign`, { taskIds: [1], workerId: 'lin' });
    expect(moved.body).toEqual({ assigned: [1], skipped: [] });
    expect(events(1)).toEqual([
      { type: 'created', from: null, to: 'unassigned', actor: 'ada' },
      { type: 'assigned', from: 'unassigned', to: 'assigned', actor: 'ada' },
      { type: 'reassigned', from: 'assigned', to: 'assigned', actor: 'ada' },
    ]);

    const overview = await ada()('GET', `${ADMIN}/overview`);
    expect(overview.body.counts).toMatchObject({ unassigned: 0, assigned: 2 });
    expect(overview.body.workers).toEqual([
      expect.objectContaining({ id: 'wen', assigned: 1 }),
      expect.objectContaining({ id: 'lin', assigned: 1 }),
    ]);
  });

  it('skips tasks that cannot move and says why', async () => {
    await ada()('POST', `${ADMIN}/tasks`);
    await ada()('POST', `${ADMIN}/assign`, { taskIds: [1, 2], workerId: 'wen' });
    // Task 2 has been submitted once: it now belongs to wen.
    server.ctx.db.prepare(`UPDATE tasks SET status = 'returned', submit_count = 1 WHERE id = 2`).run();

    const res = await ada()('POST', `${ADMIN}/assign`, { taskIds: [1, 2, 99], workerId: 'wen' });
    expect(res.body.assigned).toEqual([]);
    expect(res.body.skipped).toEqual([
      { taskId: 1, reason: 'already assigned to Wen Li' },
      { taskId: 2, reason: 'already submitted by Wen Li, so it stays with them' },
      { taskId: 99, reason: 'there is no such task in this project' },
    ]);
    const toLin = await ada()('POST', `${ADMIN}/assign`, { taskIds: [2], workerId: 'lin' });
    expect(toLin.body.skipped).toEqual([{ taskId: 2, reason: 'already submitted by Wen Li, so it stays with them' }]);
  });

  it('only assigns to workers of the project', async () => {
    await ada()('POST', `${ADMIN}/tasks`);
    const res = await ada()('POST', `${ADMIN}/assign`, { taskIds: [1], workerId: 'sam' });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('"sam" is not a worker on this project');
    const bad = await ada()('POST', `${ADMIN}/assign`, { taskIds: [], workerId: 'wen' });
    expect(bad.status).toBe(400);
  });

  it('filters the task list and flags missing media', async () => {
    await ada()('POST', `${ADMIN}/tasks`);
    await ada()('POST', `${ADMIN}/assign`, { taskIds: [2], workerId: 'lin' });
    rmSync(path.join(projectsDir, 'photos/media/b.jpg'));
    const all = await ada()('GET', `${ADMIN}/tasks`);
    expect(all.body.tasks.map((t: { mediaMissing: boolean }) => t.mediaMissing)).toEqual([false, true]);
    const lin = await ada()('GET', `${ADMIN}/tasks?worker=lin`);
    expect(lin.body.tasks.map((t: { id: number }) => t.id)).toEqual([2]);
    const unassigned = await ada()('GET', `${ADMIN}/tasks?status=unassigned`);
    expect(unassigned.body.tasks.map((t: { id: number }) => t.id)).toEqual([1]);
    expect((await ada()('GET', `${ADMIN}/tasks?status=done`)).status).toBe(400);
  });

  it('is for admins only', async () => {
    const res = await server.as('wen')('POST', `${ADMIN}/tasks`);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You are not an admin on this project');
  });
});

describe('definition freeze', () => {
  beforeEach(async () => {
    await ada()('POST', `${ADMIN}/import`);
    await ada()('POST', `${ADMIN}/tasks`);
  });
  const file = () => path.join(projectsDir, 'photos/project.yaml');

  it('rejects only this project when the checklist changes after tasks exist', () => {
    editFile(file(), '- Boxes are tight', '- Boxes are very tight');
    const registry = loadRegistry(projectsDir, server.ctx.db);
    expect(registry.projects.has('photos')).toBe(false);
    expect(registry.failures).toHaveLength(1);
    expect(registry.failures[0].projectId).toBe('photos');
    expect(registry.failures[0].issues[0].message).toMatch(/changed after tasks were created/);
    expect(registry.failures[0].issues[0].message).toMatch(/Change them back, or copy the project to a new folder/);
  });

  it('rejects a change to a control', () => {
    editFile(file(), 'labels: [person, car]', 'labels: [person, car, bus]');
    expect(loadRegistry(projectsDir, server.ctx.db).projects.has('photos')).toBe(false);
  });

  it('allows changes to members and instructions', () => {
    editFile(file(), 'worker: [wen, lin]', 'worker: [wen]');
    editFile(file(), 'Box every person and car.', 'Box every person and every car.');
    const registry = loadRegistry(projectsDir, server.ctx.db);
    expect(registry.failures).toEqual([]);
    expect(registry.projects.has('photos')).toBe(true);
  });

  it('loads again once the change is reverted', () => {
    editFile(file(), '- Boxes are tight', '- Boxes are very tight');
    expect(loadRegistry(projectsDir, server.ctx.db).projects.has('photos')).toBe(false);
    editFile(file(), '- Boxes are very tight', '- Boxes are tight');
    expect(loadRegistry(projectsDir, server.ctx.db).projects.has('photos')).toBe(true);
  });
});
