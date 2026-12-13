import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type TestServer } from './helpers';

// The repo's code project: admin ada, workers lin and mia, reviewer kai.
const P = '/api/projects/code-correctness';
let server: TestServer;

const GOOD = { verdict: 'buggy', reason: 'Line 4 uses range(n - 1), so fib(2) returns 0.' };

beforeEach(async () => {
  server = await startServer();
  const ada = server.as('ada');
  await ada('POST', `${P}/admin/import`);
  await ada('POST', `${P}/admin/tasks`);
  await ada('POST', `${P}/admin/assign`, { taskIds: [1, 2, 3, 4], workerId: 'mia' });
  await ada('POST', `${P}/admin/assign`, { taskIds: [5, 6, 7, 8], workerId: 'lin' });
});
afterEach(() => server.close());

const mia = () => server.as('mia');
const submit = (taskId: number, result: unknown, seenRound = 0, who = 'mia') =>
  server.as(who)('POST', `${P}/work/tasks/${taskId}/submit`, { seenRound, result });

function task(id: number) {
  return server.ctx.db.prepare('SELECT status, submit_count, worker_id FROM tasks WHERE id = ?').get(id) as {
    status: string;
    submit_count: number;
    worker_id: string;
  };
}

/** Stand-in for a reviewer returning a task, until the review step exists. */
function markReturned(id: number) {
  server.ctx.db.prepare(`UPDATE tasks SET status = 'returned', updated_at = updated_at + 1000 WHERE id = ?`).run(id);
}

describe('my tasks', () => {
  it('lists only my tasks, split by what I need to do', async () => {
    const res = await mia()('GET', `${P}/work/tasks`);
    expect(res.status).toBe(200);
    expect(res.body.todo.map((t: { id: number }) => t.id)).toEqual([1, 2, 3, 4]);
    expect(res.body.returned).toEqual([]);
    expect(res.body.submitted).toEqual([]);
    expect(res.body.todo[0]).toMatchObject({ id: 1, status: 'assigned', round: 0, workerId: 'mia', workerName: 'Mia Torres' });
  });

  it('is for workers only', async () => {
    const res = await server.as('kai')('GET', `${P}/work/tasks`);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You are not a worker on this project');
  });
});

describe('submit', () => {
  it('stores round 1, moves the task to waiting for review, and records the event', async () => {
    const res = await submit(1, GOOD);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ round: 1, next: 2 });
    expect(task(1)).toMatchObject({ status: 'submitted', submit_count: 1 });

    const row = server.ctx.db.prepare('SELECT round, worker_id, result FROM annotations WHERE task_id = 1').get() as {
      round: number;
      worker_id: string;
      result: string;
    };
    expect({ ...row, result: JSON.parse(row.result) }).toEqual({ round: 1, worker_id: 'mia', result: GOOD });

    const event = server.ctx.db.prepare(`SELECT * FROM events WHERE task_id = 1 AND type = 'submitted'`).get() as Record<string, unknown>;
    expect(event).toMatchObject({ actor_id: 'mia', from_status: 'assigned', to_status: 'submitted', detail: '{"round":1}' });

    const list = await mia()('GET', `${P}/work/tasks`);
    expect(list.body.todo).toHaveLength(3);
    expect(list.body.submitted.map((t: { id: number }) => t.id)).toEqual([1]);
  });

  it('rejects an answer with required fields missing, naming each field', async () => {
    const res = await submit(1, {});
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('invalid');
    expect(res.body.error.issues).toEqual([
      { path: ['verdict'], message: 'Pick an answer' },
      { path: ['reason'], message: 'This field is required' },
    ]);
    expect(task(1)).toMatchObject({ status: 'assigned', submit_count: 0 });
  });

  it('rejects an option that is not in the list, a blank reason and unknown fields', async () => {
    const res = await submit(1, { verdict: 'maybe', reason: '   ', mood: 'tired' });
    expect(res.status).toBe(422);
    expect(res.body.error.issues).toEqual(
      expect.arrayContaining([
        { path: ['verdict'], message: 'Pick one of: correct, buggy' },
        { path: ['reason'], message: 'This field is required' },
        { path: ['mood'], message: 'unknown field "mood"' },
      ]),
    );
  });

  it('refuses a task that is not mine', async () => {
    const res = await submit(5, GOOD);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'not_yours', message: 'This task is not assigned to you (it may have been reassigned).' });
    expect(task(5).status).toBe('assigned');
  });

  it('refuses a second submit of the same round', async () => {
    await submit(1, GOOD);
    const again = await submit(1, GOOD);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('already_submitted');
    const count = server.ctx.db.prepare('SELECT COUNT(*) AS n FROM annotations WHERE task_id = 1').get() as { n: number };
    expect(count.n).toBe(1);
  });

  it('refuses a page opened before the latest review', async () => {
    await submit(1, GOOD);
    markReturned(1);
    const stale = await submit(1, GOOD, 0);
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({ code: 'stale', message: 'This task changed after you opened it. Refresh to see the latest review.' });

    const fresh = await submit(1, { ...GOOD, reason: 'Fixed: range(n - 1) skips the last step; fib(2) gives 0.' }, 1);
    expect(fresh.status).toBe(200);
    expect(fresh.body.round).toBe(2);
    expect(task(1)).toMatchObject({ status: 'submitted', submit_count: 2 });
  });

  it('offers returned tasks before new ones as the next task', async () => {
    await submit(3, GOOD);
    markReturned(3);
    const res = await submit(1, GOOD);
    expect(res.body.next).toBe(3);
  });

  it('says when there is nothing left to do', async () => {
    for (const id of [1, 2, 3]) await submit(id, GOOD);
    expect((await submit(4, GOOD)).body.next).toBeNull();
  });

  it('checks the request shape', async () => {
    const noRound = await mia()('POST', `${P}/work/tasks/1/submit`, { result: GOOD });
    expect(noRound.status).toBe(400);
    const noResult = await mia()('POST', `${P}/work/tasks/1/submit`, { seenRound: 0, result: 'buggy' });
    expect(noResult.status).toBe(400);
    const badId = await mia()('POST', `${P}/work/tasks/abc/submit`, { seenRound: 0, result: GOOD });
    expect(badId.status).toBe(400);
    const missing = await mia()('POST', `${P}/work/tasks/99/submit`, { seenRound: 0, result: GOOD });
    expect(missing.status).toBe(404);
  });

  it('is for workers only', async () => {
    const res = await submit(1, GOOD, 0, 'kai');
    expect(res.status).toBe(403);
    expect(task(1).status).toBe('assigned');
  });
});

describe('reading one task', () => {
  it('gives the worker the item and an empty history', async () => {
    const res = await mia()('GET', `${P}/tasks/1`);
    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({ id: 1, status: 'assigned', round: 0, workerId: 'mia' });
    expect(Object.keys(res.body.item.data)).toEqual(expect.arrayContaining(['id', 'spec', 'code']));
    expect(res.body.media).toEqual({});
    expect(res.body.rounds).toEqual([]);
  });

  it('shows every round with its result', async () => {
    await submit(1, GOOD);
    const res = await mia()('GET', `${P}/tasks/1`);
    expect(res.body.rounds).toEqual([
      { round: 1, workerId: 'mia', workerName: 'Mia Torres', result: GOOD, submittedAt: expect.any(Number), review: null },
    ]);
  });

  it("keeps other workers out of a worker's task", async () => {
    const res = await server.as('lin')('GET', `${P}/tasks/1`);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('This task is not assigned to you');
  });

  it('shows a task to reviewers only once it has been submitted', async () => {
    const before = await server.as('kai')('GET', `${P}/tasks/1`);
    expect(before.status).toBe(403);
    await submit(1, GOOD);
    const after = await server.as('kai')('GET', `${P}/tasks/1`);
    expect(after.status).toBe(200);
  });

  it('shows any task to the admin, and none to non-members', async () => {
    expect((await server.as('ada')('GET', `${P}/tasks/6`)).status).toBe(200);
    expect((await server.as('sam')('GET', `${P}/tasks/1`)).status).toBe(403);
    expect((await server.as('ada')('GET', `${P}/tasks/99`)).status).toBe(404);
  });
});
