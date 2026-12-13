import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { durationOf, readWav } from '../scripts/wav';
import { REPO_PROJECTS, startServer, type TestServer } from './helpers';

// The repo's audio project: admin ada, workers sam and lin, reviewer wen.
let server: TestServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('the audio project', () => {
  const P = '/api/projects/call-transcripts';
  const turn = (over: Record<string, unknown> = {}) => ({ id: 'r1', label: 'caller', start: 0.4, end: 4.99, ...over });

  async function ready() {
    server = await startServer();
    const ada = server.as('ada');
    await ada('POST', `${P}/admin/import`);
    await ada('POST', `${P}/admin/tasks`);
    await ada('POST', `${P}/admin/assign`, { taskIds: [1, 2], workerId: 'sam' });
    return server;
  }

  it('rejects a segment that ends before it starts, and an unknown speaker, with paths to them', async () => {
    const s = await ready();
    const submit = (turns: unknown[]) => s.as('sam')('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: { turns } });
    const backwards = await submit([turn(), turn({ id: 'r2', label: 'agent', start: 6, end: 5.5 })]);
    expect(backwards.status).toBe(422);
    expect(backwards.body.error.issues).toEqual([{ path: ['turns', 1, 'end'], message: 'end must be after start' }]);
    const robot = await submit([turn({ label: 'robot' })]);
    expect(robot.body.error.issues).toEqual([{ path: ['turns', 0, 'label'], message: 'Pick one of: caller, agent' }]);
    expect((await submit([])).body.error.issues).toEqual([{ path: ['turns'], message: 'Add at least one segment' }]);
    const good = await submit([turn(), turn({ id: 'r2', label: 'agent', start: 5.59, end: 8.72 })]);
    expect(good.status).toBe(200);
  });

  it('serves the call as audio that can be played from any point', async () => {
    const s = await ready();
    const detail = await s.as('sam')('GET', `${P}/tasks/1`);
    expect(detail.body.media).toEqual({ call: { url: '/media/call-transcripts/media/call-01.wav', missing: false } });
    expect(detail.body.item.data.topic).toBe('A parcel sent to an old address');
    const whole = await fetch(s.base + detail.body.media.call.url, { headers: { cookie: 'uid=sam' } });
    expect(whole.status).toBe(200);
    expect(whole.headers.get('content-type')).toBe('audio/wav');
    // Browsers seek in audio with range requests.
    const part = await fetch(s.base + detail.body.media.call.url, { headers: { cookie: 'uid=sam', range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect((await part.arrayBuffer()).byteLength).toBe(100);
  });
});

describe('the generated calls', () => {
  const dir = path.join(REPO_PROJECTS, 'call-transcripts');
  const items = parse(readFileSync(path.join(dir, 'data/items.yaml'), 'utf8')) as { id: string; audio: string; seconds: number }[];
  const key = JSON.parse(readFileSync(path.join(dir, 'data/answer-key.json'), 'utf8')) as { id: string; turns: { start: number; end: number }[] }[];

  it('match their items and answer key', () => {
    expect(items.map((i) => i.id)).toEqual(key.map((k) => k.id));
    for (const item of items) {
      const pcm = readWav(readFileSync(path.join(dir, item.audio)));
      const seconds = durationOf(pcm);
      expect(Math.abs(seconds - item.seconds)).toBeLessThan(0.06);
      const turns = key.find((k) => k.id === item.id)!.turns;
      turns.forEach((turn, i) => {
        expect(turn.end).toBeGreaterThan(turn.start);
        expect(turn.end).toBeLessThanOrEqual(seconds);
        if (i > 0) expect(turn.start).toBeGreaterThan(turns[i - 1].end);
      });
    }
  });
});
