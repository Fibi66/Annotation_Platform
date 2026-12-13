import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FAKE_JPEG } from './fixtures';
import { copyProjects, startServer, type TestServer } from './helpers';

// The repo's image project: admin ada, workers wen and lin, reviewers sam and kai.
let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('the image project', () => {
  const P = '/api/projects/street-objects';
  const box = (over: Record<string, unknown> = {}) => ({ id: 'r1', label: 'person', x: 10, y: 20, width: 30, height: 50, ...over });

  async function ready(dir?: string) {
    server = await startServer(dir);
    const ada = server.as('ada');
    await ada('POST', `${P}/admin/import`);
    await ada('POST', `${P}/admin/tasks`);
    await ada('POST', `${P}/admin/assign`, { taskIds: [1, 2], workerId: 'wen' });
    return server;
  }

  it('accepts boxes and rejects a box past the edge with the path to it', async () => {
    const s = await ready();
    const bad = await s.as('wen')('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: { objects: [box(), box({ id: 'r2', x: 90, width: 20 })] } });
    expect(bad.status).toBe(422);
    expect(bad.body.error.issues).toEqual([{ path: ['objects', 1, 'width'], message: 'the box goes past the right edge (x + width > 100)' }]);
    const good = await s.as('wen')('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: { objects: [box(), box({ id: 'r2', label: 'dog', x: 80, width: 20 })] } });
    expect(good.status).toBe(200);
  });

  it('gives the image as a media link', async () => {
    const s = await ready();
    const detail = await s.as('wen')('GET', `${P}/tasks/1`);
    expect(detail.body.media).toEqual({ photo: { url: '/media/street-objects/media/street-01.jpg', missing: false } });
    const image = await fetch(s.base + detail.body.media.photo.url, { headers: { cookie: s.cookie('wen') } });
    expect(image.status).toBe(200);
  });

  it('blocks a task whose image was deleted after import', async () => {
    const dir = copyProjects();
    const s = await ready(dir);
    rmSync(path.join(dir, 'street-objects/media/street-01.jpg'));

    const detail = await s.as('wen')('GET', `${P}/tasks/1`);
    expect(detail.body.media.photo.missing).toBe(true);
    const res = await s.as('wen')('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: { objects: [box()] } });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'media_missing', message: 'File not found: media/street-01.jpg. This task cannot be submitted.' });
    const tasks = await s.as('ada')('GET', `${P}/admin/tasks`);
    expect(tasks.body.tasks.find((t: { id: number }) => t.id === 1).mediaMissing).toBe(true);

    // Putting the file back unblocks it.
    mkdirSync(path.join(dir, 'street-objects/media'), { recursive: true });
    writeFileSync(path.join(dir, 'street-objects/media/street-01.jpg'), FAKE_JPEG);
    expect((await s.as('wen')('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: { objects: [box()] } })).status).toBe(200);
  });
});
