import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { photoProjectFiles } from './fixtures';
import { makeProjects, startServer, type TestServer } from './helpers';

// The repo's code project: admin ada, workers lin and mia, reviewer kai.
const P = '/api/projects/code-correctness';
let server: TestServer;

const ANSWER = { verdict: 'buggy', reason: 'Line 4: range(n - 1) stops one step early.' };
const FIXED = { verdict: 'buggy', reason: 'Line 4: range(n - 1) stops one step early, so fib(3) returns 1, not 2.' };

async function setup(s: TestServer) {
  const ada = s.as('ada');
  await ada('POST', `${P}/admin/import`);
  await ada('POST', `${P}/admin/tasks`);
  await ada('POST', `${P}/admin/assign`, { taskIds: [1, 2, 3, 4], workerId: 'mia' });
  await ada('POST', `${P}/admin/assign`, { taskIds: [5, 6, 7, 8], workerId: 'lin' });
}

beforeEach(async () => {
  server = await startServer();
  await setup(server);
});
afterEach(() => server.close());

const submit = (taskId: number, result: unknown, seenRound = 0, who = 'mia') =>
  server.as(who)('POST', `${P}/work/tasks/${taskId}/submit`, { seenRound, result });
const review = (taskId: number, body: Record<string, unknown>, who = 'kai') => server.as(who)('POST', `${P}/review/tasks/${taskId}`, body);
const RETURN = { round: 1, decision: 'fail', checked: [0], comment: 'Give an input that breaks it.' };
const PASS = (round: number) => ({ round, decision: 'pass', checked: [0, 1] });

const statusOf = (id: number) => (server.ctx.db.prepare('SELECT status FROM tasks WHERE id = ?').get(id) as { status: string }).status;

describe('the review loop', () => {
  it('returns a task with the comment, takes the fix, and passes it', async () => {
    await submit(1, ANSWER);
    expect((await server.as('kai')('GET', `${P}/review/tasks`)).body.waiting.map((t: { id: number }) => t.id)).toEqual([1]);

    const returned = await review(1, RETURN);
    expect(returned.status).toBe(200);
    expect(returned.body).toEqual({ decision: 'fail', next: null });
    expect(statusOf(1)).toBe('returned');

    // The worker sees it first in her list, with the comment and the unmet item.
    const mine = await server.as('mia')('GET', `${P}/work/tasks`);
    expect(mine.body.returned.map((t: { id: number }) => t.id)).toEqual([1]);
    const detail = await server.as('mia')('GET', `${P}/tasks/1`);
    expect(detail.body.rounds[0].review).toMatchObject({
      decision: 'fail',
      comment: 'Give an input that breaks it.',
      failedChecks: ['The reason points to the real bug, or explains why the code is correct'],
      reviewerName: 'Kai Novak',
    });

    const again = await submit(1, FIXED, 1);
    expect(again.body.round).toBe(2);
    const passed = await review(1, PASS(2));
    expect(passed.status).toBe(200);
    expect(statusOf(1)).toBe('passed');

    const events = server.ctx.db
      .prepare('SELECT type, actor_id AS actor, from_status AS "from", to_status AS "to" FROM events WHERE task_id = 1 ORDER BY id')
      .all();
    expect(events).toEqual([
      { type: 'created', actor: 'ada', from: null, to: 'unassigned' },
      { type: 'assigned', actor: 'ada', from: 'unassigned', to: 'assigned' },
      { type: 'submitted', actor: 'mia', from: 'assigned', to: 'submitted' },
      { type: 'returned', actor: 'kai', from: 'submitted', to: 'returned' },
      { type: 'submitted', actor: 'mia', from: 'returned', to: 'submitted' },
      { type: 'passed', actor: 'kai', from: 'submitted', to: 'passed' },
    ]);
  });

  it('counts the pass rate over review decisions, for the project and the worker', async () => {
    await submit(1, ANSWER);
    await review(1, RETURN);
    await submit(1, FIXED, 1);
    await review(1, PASS(2));
    const overview = (await server.as('ada')('GET', `${P}/admin/overview`)).body;
    expect(overview).toMatchObject({ reviews: 2, passRate: 0.5, progress: 1 / 8 });
    expect(overview.counts).toMatchObject({ passed: 1, assigned: 7 });
    expect(overview.workers.find((w: { id: string }) => w.id === 'mia')).toMatchObject({ reviews: 2, passRate: 0.5, passed: 1 });
    expect(overview.workers.find((w: { id: string }) => w.id === 'lin')).toMatchObject({ reviews: 0, passRate: null });
  });

  it('lists waiting tasks oldest first, and what I reviewed', async () => {
    await submit(2, ANSWER);
    await submit(1, ANSWER);
    await submit(6, ANSWER, 0, 'lin');
    const queue = (await server.as('kai')('GET', `${P}/review/tasks`)).body;
    expect(queue.waiting.map((t: { id: number }) => t.id)).toEqual([2, 1, 6]);

    const res = await review(2, PASS(1));
    expect(res.body.next).toBe(1);
    const after = (await server.as('kai')('GET', `${P}/review/tasks`)).body;
    expect(after.waiting.map((t: { id: number }) => t.id)).toEqual([1, 6]);
    expect(after.reviewed).toEqual([
      { taskId: 2, itemId: expect.any(String), round: 1, decision: 'pass', reviewedAt: expect.any(Number), status: 'passed', workerName: 'Mia Torres' },
    ]);
  });
});

describe('review rules', () => {
  beforeEach(async () => {
    await submit(1, ANSWER);
  });

  it('passes only with every checklist item ticked', async () => {
    const res = await review(1, { round: 1, decision: 'pass', checked: [0] });
    expect(res.status).toBe(422);
    expect(res.body.error.issues).toEqual([
      {
        path: ['checked'],
        message: 'To pass, tick every checklist item. Not ticked: The reason points to the real bug, or explains why the code is correct',
      },
    ]);
    expect(statusOf(1)).toBe('submitted');
  });

  it('returns only with a comment', async () => {
    const res = await review(1, { round: 1, decision: 'fail', checked: [], comment: '  ' });
    expect(res.status).toBe(422);
    expect(res.body.error.issues).toEqual([{ path: ['comment'], message: 'Say what the worker should fix' }]);
  });

  it('checks the request shape', async () => {
    expect((await review(1, { round: 1, decision: 'maybe', checked: [] })).status).toBe(400);
    expect((await review(1, { round: 1, decision: 'pass', checked: [0, 2] })).status).toBe(400);
    expect((await review(1, { round: 1, decision: 'pass', checked: [0, 0] })).status).toBe(400);
    expect((await review(1, { decision: 'pass', checked: [0, 1] })).status).toBe(400);
  });

  it('decides each round once', async () => {
    await review(1, PASS(1));
    const second = await review(1, RETURN);
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({ code: 'already_reviewed', message: 'Round 1 was already passed by Kai Novak.' });
  });

  it('refuses a review of an older round', async () => {
    await review(1, RETURN);
    await submit(1, FIXED, 1);
    const old = await review(1, PASS(1));
    expect(old.status).toBe(409);
    expect(old.body.error.code).toBe('already_reviewed');
    expect(statusOf(1)).toBe('submitted');
  });

  it('refuses a task that is not waiting for review', async () => {
    const res = await review(2, PASS(1));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'not_submitted', message: 'This task is not waiting for review.' });
    expect(statusOf(2)).toBe('assigned');
  });

  it('is for reviewers only', async () => {
    expect((await review(1, PASS(1), 'mia')).status).toBe(403);
    expect((await review(1, PASS(1), 'ada')).status).toBe(403);
    expect((await server.as('mia')('GET', `${P}/review/tasks`)).status).toBe(403);
  });

  it('shows the activity log to the admin only', async () => {
    const admin = await server.as('ada')('GET', `${P}/tasks/1`);
    expect(admin.body.events.map((e: { type: string }) => e.type)).toEqual(['created', 'assigned', 'submitted']);
    expect(admin.body.events[1]).toMatchObject({ actorName: 'Ada Park', detail: { workerId: 'mia', previousWorkerId: null } });
    expect((await server.as('kai')('GET', `${P}/tasks/1`)).body.events).toBeUndefined();
    expect((await server.as('mia')('GET', `${P}/tasks/1`)).body.events).toBeUndefined();
  });
});

describe('two reviewers', () => {
  it('lets only the first decision count', async () => {
    const photos = await startServer(makeProjects(photoProjectFiles()));
    try {
      const A = '/api/projects/photos';
      await photos.as('ada')('POST', `${A}/admin/import`);
      await photos.as('ada')('POST', `${A}/admin/tasks`);
      await photos.as('ada')('POST', `${A}/admin/assign`, { taskIds: [1], workerId: 'wen' });
      const box = { id: 'r1', label: 'person', x: 10, y: 10, width: 30, height: 60 };
      expect((await photos.as('wen')('POST', `${A}/work/tasks/1/submit`, { seenRound: 0, result: { boxes: [box] } })).status).toBe(200);

      const first = await photos.as('sam')('POST', `${A}/review/tasks/1`, { round: 1, decision: 'pass', checked: [0, 1] });
      expect(first.status).toBe(200);
      const second = await photos.as('kai')('POST', `${A}/review/tasks/1`, { round: 1, decision: 'fail', checked: [], comment: 'Box the car too.' });
      expect(second.status).toBe(409);
      expect(second.body.error.message).toBe('Round 1 was already passed by Sam Rivera.');
      const reviews = photos.ctx.db.prepare('SELECT COUNT(*) AS n FROM reviews').get() as { n: number };
      expect(reviews.n).toBe(1);
    } finally {
      await photos.close();
    }
  });
});
