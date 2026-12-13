import { symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveMedia } from '../server/routes/media';
import { FAKE_JPEG, photoProjectFiles } from './fixtures';
import { makeProjects, startServer, type TestServer } from './helpers';

let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('media files', () => {
  it('serves a project file to members, with its type', async () => {
    server = await startServer(makeProjects(photoProjectFiles()));
    const res = await fetch(`${server.base}/media/photos/media/a.jpg`, { headers: { cookie: server.cookie('wen') } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(FAKE_JPEG);
  });

  it('keeps out people who are not signed in or not members', async () => {
    server = await startServer(makeProjects(photoProjectFiles()));
    expect((await server.as()('GET', '/media/photos/media/a.jpg')).status).toBe(401);
    expect((await server.as('mia')('GET', '/media/photos/media/a.jpg')).status).toBe(403);
    expect((await server.as('wen')('GET', '/media/nope/media/a.jpg')).status).toBe(404);
  });

  it('serves nothing outside the project folder and nothing but media', async () => {
    server = await startServer(makeProjects(photoProjectFiles()));
    const wen = server.as('wen');
    expect((await wen('GET', '/media/photos/..%2F..%2Fusers.yaml')).status).toBe(404);
    expect((await wen('GET', '/media/photos/%2E%2E/%2E%2E/etc/passwd.jpg')).status).toBe(404);
    expect((await wen('GET', '/media/photos/project.yaml')).status).toBe(404);
    expect((await wen('GET', '/media/photos/data/items.yaml')).status).toBe(404);
    expect((await wen('GET', '/media/photos/media/missing.jpg')).status).toBe(404);
  });

  it('does not follow a link out of the project folder', () => {
    const dir = makeProjects(photoProjectFiles());
    const outside = path.join(path.dirname(dir), 'secret.jpg');
    writeFileSync(outside, FAKE_JPEG);
    symlinkSync(outside, path.join(dir, 'photos/media/link.jpg'));
    expect(resolveMedia(path.join(dir, 'photos'), ['media', 'link.jpg'])).toBeNull();
    expect(resolveMedia(path.join(dir, 'photos'), ['media', 'a.jpg'])).toMatchObject({ type: 'image/jpeg' });
  });
});
