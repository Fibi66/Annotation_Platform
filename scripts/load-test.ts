// How the app holds up at the size it is built for: 50 projects, about 20,000 tasks.
//
//   npm run load-test
//
// Builds the projects in a temporary folder: one copy of street-objects with
// 10,000 items (its eight photos, reused) and 49 copies of code-correctness with
// 200 items each, written as JSON Lines, the format for large files. Then it drives the tasks through the real HTTP routes, as the
// admins, workers and reviewers named in each project.yaml would: import, create
// tasks, assign, submit, review (three in ten of the big project's tasks are
// returned), fix and pass. Last, it sends 500 submits at the same moment. It
// prints how long each kind of request took.
//
// The app runs in this process on a throwaway database, so projects/ and
// storage/ are never touched. It takes about two minutes on a recent laptop.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { parse, parseDocument } from 'yaml';
import type { TaskListResponse, WorkListResponse } from '../shared/api';
import { isPerRegion, isRegionControl, type ControlDef } from '../shared/controls';
import type { ProjectDefinition } from '../shared/definition/schema';
import { createApp } from '../server/app';
import { makeSessionToken, SESSION_COOKIE } from '../server/auth';
import type { AppContext } from '../server/context';
import { openDb } from '../server/db';
import { loadRegistry } from '../server/projects/registry';

const BIG = { source: 'street-objects', id: 'big-image', tasks: 10_000 };
const SMALL = { source: 'code-correctness', projects: 49, tasks: 200, submitted: 40, reviewed: 20 };
const BURST = 500;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'annotation-load-'));
const projectsDir = path.join(tmp, 'projects');
const smallIds = Array.from({ length: SMALL.projects }, (_, i) => `code-${String(i + 1).padStart(2, '0')}`);

type Item = Record<string, unknown>;

function readItems(file: string): Item[] {
  const text = readFileSync(file, 'utf8');
  if (file.endsWith('.jsonl')) return text.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as Item);
  return (file.endsWith('.json') ? JSON.parse(text) : parse(text)) as Item[];
}

/** Copy projects/<source> to the temporary folder with `count` items as JSON Lines, made by repeating its own items. */
function copyProject(source: string, id: string, count: number) {
  const dir = path.join(projectsDir, id);
  cpSync(path.join(root, 'projects', source), dir, { recursive: true });
  const definition = path.join(dir, 'project.yaml');
  const doc = parseDocument(readFileSync(definition, 'utf8'));
  const file = String(doc.getIn(['data', 'file']));
  const items = readItems(path.join(dir, file));
  const copies = Array.from({ length: count }, (_, i) => ({ ...items[i % items.length], id: `item-${i + 1}` }));
  const jsonl = file.replace(/\.[^./]+$/, '.jsonl');
  writeFileSync(path.join(dir, jsonl), copies.map((item) => JSON.stringify(item)).join('\n') + '\n');
  doc.setIn(['data', 'file'], jsonl);
  writeFileSync(definition, String(doc));
}

/** A valid answer for any definition: one region per region control, the first option, a short text. */
function answerFor(def: ProjectDefinition): Record<string, unknown> {
  const valueOf = (control: ControlDef) => (control.type === 'choice' ? control.options[0] : 'Looks right.');
  const answer: Record<string, unknown> = {};
  for (const control of def.controls) {
    if (isRegionControl(control)) {
      const place = control.type === 'bbox' ? { x: 10, y: 10, width: 20, height: 30 } : { start: 0.5, end: 1.5 };
      const region: Record<string, unknown> = { id: 'r1', label: control.labels[0], ...place };
      for (const other of def.controls) if (isPerRegion(other) && other.target === control.target) region[other.name] = valueOf(other);
      answer[control.name] = [region];
    } else if (!isPerRegion(control)) {
      answer[control.name] = valueOf(control);
    }
  }
  return answer;
}

// ---- Requests, timed by kind ----

let base = '';
let ctx: AppContext;
/** Sessions are made directly instead of through the sign-in form: the passwords are not what is measured. */
const cookies = new Map<string, string>();
const cookieOf = (user: string) => {
  if (!cookies.has(user)) cookies.set(user, `${SESSION_COOKIE}=${makeSessionToken(ctx, user, 24 * 60 * 60 * 1000)}`);
  return cookies.get(user)!;
};
const timings = new Map<string, { ms: number[]; bytes: number }>();

async function send(user: string, method: 'GET' | 'POST', url: string, body?: unknown) {
  const start = performance.now();
  const res = await fetch(base + url, {
    method,
    headers: { cookie: cookieOf(user), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, text, ms: performance.now() - start };
}

async function timed<T>(kind: string, user: string, method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  const res = await send(user, method, url, body);
  if (res.status >= 300) throw new Error(`${method} ${url} as ${user} failed with ${res.status}: ${res.text}`);
  const entry = timings.get(kind) ?? { ms: [], bytes: 0 };
  entry.ms.push(res.ms);
  entry.bytes = Buffer.byteLength(res.text);
  timings.set(kind, entry);
  return JSON.parse(res.text) as T;
}

async function repeat(times: number, kind: string, user: string, url: string) {
  for (let i = 0; i < times; i++) await timed(kind, user, 'GET', url);
}

const n = (x: number) => x.toLocaleString('en-US');
const api = (id: string) => `/api/projects/${id}`;

// ---- Build the projects and start the app ----

mkdirSync(projectsDir);
cpSync(path.join(root, 'projects', 'users.yaml'), path.join(projectsDir, 'users.yaml'));
copyProject(BIG.source, BIG.id, BIG.tasks);
for (const id of smallIds) copyProject(SMALL.source, id, SMALL.tasks);

const dbFile = path.join(tmp, 'app.db');
const db = openDb(dbFile);
const startup = performance.now();
const registry = loadRegistry(projectsDir, db);
const startupMs = performance.now() - startup;
ctx = { db, registry, now: Date.now, secret: randomBytes(32) };
const server = createApp(ctx).listen(0, '127.0.0.1');
let failed = false;

try {
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  if (registry.failures.length) throw new Error(`Projects failed to load: ${registry.failures.map((f) => f.projectId).join(', ')}`);
  const big = registry.projects.get(BIG.id)!.definition;
  const small = registry.projects.get(smallIds[0])!.definition;
  const bigAnswer = answerFor(big);
  const smallAnswer = answerFor(small);
  const allChecks = (def: ProjectDefinition) => def.review.checklist.map((_, i) => i);
  const B = api(BIG.id);
  const [bigAdmin] = big.members.admin;
  const [smallAdmin] = small.members.admin;
  const projectsOf = (user: string) =>
    [...registry.projects.values()].filter((p) => Object.values(p.definition.members).some((ids) => ids.includes(user))).length;
  console.log(`Driving ${n(BIG.tasks + SMALL.projects * SMALL.tasks)} tasks in ${n(registry.projects.size)} projects. This takes a minute or two.`);

  // Import and create tasks everywhere.
  for (const id of [BIG.id, ...smallIds]) {
    const size = n(id === BIG.id ? BIG.tasks : SMALL.tasks);
    const admin = id === BIG.id ? bigAdmin : smallAdmin;
    await timed(`admin: import ${size} items`, admin, 'POST', `${api(id)}/admin/import`);
    await timed(`admin: create ${size} tasks`, admin, 'POST', `${api(id)}/admin/tasks`);
  }

  // The big project: share the tasks among its workers, submit them all, then review.
  const bigList = `admin: task list (${n(BIG.tasks)} tasks)`;
  const ids = (await timed<TaskListResponse>(bigList, bigAdmin, 'GET', `${B}/admin/tasks`)).tasks.map((t) => t.id);
  const workers = big.members.worker;
  const share = Math.ceil(ids.length / workers.length);
  const workerOf = (i: number) => workers[Math.floor(i / share)];
  for (let w = 0; w < workers.length; w++) {
    const taskIds = ids.slice(w * share, (w + 1) * share);
    await timed(`admin: assign ${n(taskIds.length)} tasks at once`, bigAdmin, 'POST', `${B}/admin/assign`, { taskIds, workerId: workers[w] });
  }
  for (let i = 0; i < ids.length; i++) {
    await timed('worker: submit', workerOf(i), 'POST', `${B}/work/tasks/${ids[i]}/submit`, { seenRound: 0, result: bigAnswer });
  }
  const [reviewer, secondReviewer = reviewer] = big.members.reviewer;
  await repeat(20, `reviewer: queue (${n(ids.length)} waiting)`, reviewer, `${B}/review/tasks`);

  const returned: number[] = [];
  for (let i = 0; i < ids.length; i++) {
    const fail = i % 10 < 3;
    if (fail) returned.push(i);
    await timed('reviewer: pass or return', reviewer, 'POST', `${B}/review/tasks/${ids[i]}`, {
      round: 1,
      decision: fail ? 'fail' : 'pass',
      checked: fail ? allChecks(big).slice(1) : allChecks(big),
      comment: fail ? 'One object has no box.' : '',
    });
  }
  for (const i of returned) {
    await timed('worker: submit a fix', workerOf(i), 'POST', `${B}/work/tasks/${ids[i]}/submit`, { seenRound: 1, result: bigAnswer });
  }
  for (const i of returned) {
    await timed('reviewer: pass or return', secondReviewer, 'POST', `${B}/review/tasks/${ids[i]}`, {
      round: 2,
      decision: 'pass',
      checked: allChecks(big),
      comment: '',
    });
  }

  // The small projects: half the tasks to each of two workers, some submitted, some reviewed.
  const [first, second = first] = small.members.worker;
  for (const id of smallIds) {
    const P = api(id);
    const taskIds = (await timed<TaskListResponse>(`admin: task list (${n(SMALL.tasks)} tasks)`, smallAdmin, 'GET', `${P}/admin/tasks`)).tasks.map((t) => t.id);
    const half = taskIds.length / 2;
    await timed(`admin: assign ${n(half)} tasks at once`, smallAdmin, 'POST', `${P}/admin/assign`, { taskIds: taskIds.slice(0, half), workerId: first });
    await timed(`admin: assign ${n(half)} tasks at once`, smallAdmin, 'POST', `${P}/admin/assign`, { taskIds: taskIds.slice(half), workerId: second });
    for (const t of taskIds.slice(0, SMALL.submitted)) {
      await timed('worker: submit', first, 'POST', `${P}/work/tasks/${t}/submit`, { seenRound: 0, result: smallAnswer });
    }
    for (const t of taskIds.slice(0, SMALL.reviewed)) {
      await timed('reviewer: pass or return', small.members.reviewer[0], 'POST', `${P}/review/tasks/${t}`, {
        round: 1,
        decision: 'pass',
        checked: allChecks(small),
        comment: '',
      });
    }
  }

  // Pages, once everything has happened.
  await repeat(20, `worker: portal (${n(projectsOf(first))} projects)`, first, '/api/portal');
  await repeat(20, `worker: task list (${n(share)} tasks)`, workers[0], `${B}/work/tasks`);
  await repeat(20, 'task page (2 rounds, all events)', bigAdmin, `${B}/tasks/${ids[returned[0]]}`);
  await repeat(20, `admin: overview (${n(BIG.tasks)} tasks)`, bigAdmin, `${B}/admin/overview`);
  await repeat(20, `admin: portal (${n(projectsOf(bigAdmin))} projects)`, bigAdmin, '/api/portal');
  await repeat(10, bigList, bigAdmin, `${B}/admin/tasks`);

  // Many submits at the same moment, from the second worker's untouched tasks.
  const burst: string[] = [];
  for (const id of smallIds) {
    if (burst.length >= BURST) break;
    const { todo } = (await send(second, 'GET', `${api(id)}/work/tasks`).then((r) => JSON.parse(r.text))) as WorkListResponse;
    for (const t of todo.slice(0, BURST - burst.length)) burst.push(`${api(id)}/work/tasks/${t.id}/submit`);
  }
  const burstStart = performance.now();
  const results = await Promise.all(burst.map((url) => send(second, 'POST', url, { seenRound: 0, result: smallAnswer })));
  const burstMs = performance.now() - burstStart;

  // ---- Report ----
  const fmt = (ms: number) => (ms < 10 ? ms.toFixed(1) : Math.round(ms).toString()).padStart(6) + ' ms';
  const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} kB`).padStart(8);
  const at = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  console.log('');
  console.log(`${'Request'.padEnd(40)}${'Count'.padStart(7)}${'Median'.padStart(10)}${'95%'.padStart(10)}${'Slowest'.padStart(10)}${'Reply'.padStart(8)}`);
  for (const [kind, { ms, bytes }] of timings) {
    const sorted = [...ms].sort((a, b) => a - b);
    console.log(`${kind.padEnd(40)}${n(ms.length).padStart(7)}${fmt(at(sorted, 0.5))}${fmt(at(sorted, 0.95))}${fmt(sorted[sorted.length - 1])}${size(bytes)}`);
  }
  const ok = results.filter((r) => r.status === 200).length;
  console.log('');
  console.log(`${n(burst.length)} submits sent at the same moment: ${n(ok)} saved, all done in ${Math.round(burstMs)} ms.`);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const rows = ['items', 'tasks', 'annotations', 'reviews', 'events']
    .map((table) => `${n((db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n)} ${table}`)
    .join(', ');
  console.log(`Database: ${rows}; ${(statSync(dbFile).size / 1e6).toFixed(1)} MB. Loading the ${n(registry.projects.size)} projects took ${Math.round(startupMs)} ms.`);
  if (ok !== burst.length) failed = true;
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  failed = true;
} finally {
  server.close();
  db.close();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
