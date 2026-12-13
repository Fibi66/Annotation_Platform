// `npm run screenshots`: start the app on a free port with a throwaway
// database, put tasks into different states through the API (as the admin,
// workers and reviewers of the repo projects), and save the README
// screenshots to docs/screenshots/. Needs Google Chrome.
//
// Drawing boxes and segments by hand is not covered here: the states come
// from the API, so the pages show real saved answers.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs', 'screenshots');

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const port = await freePort();
const base = `http://localhost:${port}`;
const tmp = mkdtempSync(path.join(os.tmpdir(), 'annotation-screens-'));
const server = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'server', 'index.ts')], {
  cwd: root,
  env: { ...process.env, PORT: String(port), DB_FILE: path.join(tmp, 'app.db') },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let browser;
const finish = async (code) => {
  await browser?.close().catch(() => {});
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
  process.exit(code);
};

/** Call the API as a user; stop on any error, since every step must work. */
const as = (user) => async (method, url, body) => {
  const res = await fetch(base + url, {
    method,
    headers: { cookie: `uid=${user}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${url} as ${user}: ${res.status} ${JSON.stringify(json)}`);
  return json;
};

/** Import the items, create one task per item, assign them; returns the task ids in item order. */
async function setUp(project, assignments) {
  const ada = as('ada');
  await ada('POST', `/api/projects/${project}/admin/import`);
  await ada('POST', `/api/projects/${project}/admin/tasks`);
  const { tasks } = await ada('GET', `/api/projects/${project}/admin/tasks`);
  const ids = tasks.map((t) => t.id);
  for (const [worker, positions] of Object.entries(assignments)) {
    await ada('POST', `/api/projects/${project}/admin/assign`, { taskIds: positions.map((i) => ids[i]), workerId: worker });
  }
  return ids;
}
const submit = (worker, project, task, seenRound, result) =>
  as(worker)('POST', `/api/projects/${project}/work/tasks/${task}/submit`, { seenRound, result });
const review = (reviewer, project, task, round, decision, checked, comment = '') =>
  as(reviewer)('POST', `/api/projects/${project}/review/tasks/${task}`, { round, decision, checked, comment });

try {
  for (let i = 0; ; i++) {
    const ok = await fetch(`${base}/api/session`).then(() => true, () => false);
    if (ok) break;
    if (i > 120 || server.exitCode !== null) throw new Error('The app did not start.');
    await new Promise((r) => setTimeout(r, 500));
  }

  // Image: wen misses the bicycle behind, sam returns it; wen's second photo waits for review.
  const street = await setUp('street-objects', { wen: [0, 1, 2, 3], lin: [4, 5] });
  const box = (id, label, x, y, width, height) => ({ id, label, x, y, width, height });
  await submit('wen', 'street-objects', street[0], 0, {
    objects: [box('r1', 'person', 58.9, 32.4, 13, 45.1), box('r2', 'person', 65.6, 33.2, 12.5, 48.3), box('r3', 'bicycle', 48.1, 51.7, 37.8, 35.3)],
  });
  await review('sam', 'street-objects', street[0], 1, 'fail', [1, 2], 'There are two bicycles: the one behind the first needs its own box.');
  await submit('wen', 'street-objects', street[1], 0, {
    objects: [box('r1', 'person', 58.3, 30.5, 10.6, 49.5), box('r2', 'dog', 53.3, 56.6, 5.3, 23.6)],
  });

  // Audio: turns and transcripts from the answer key. Call 1 goes round twice and passes; call 2 is returned.
  const calls = await setUp('call-transcripts', { sam: [0, 1, 2], lin: [3, 4, 5] });
  const key = JSON.parse(readFileSync(path.join(root, 'projects/call-transcripts/data/answer-key.json'), 'utf8'));
  const turnsOf = (callId, edit = {}) =>
    key
      .find((k) => k.id === callId)
      .turns.map((t, i) => ({ id: `r${i + 1}`, label: t.speaker, start: Math.round(t.start * 100) / 100, end: Math.round(t.end * 100) / 100, transcript: edit[i] ?? t.text }));
  await submit('sam', 'call-transcripts', calls[0], 0, { turns: turnsOf('call-01', { 2: "Sure, it's four seven two nine." }) });
  await review('wen', 'call-transcripts', calls[0], 1, 'fail', [0, 1, 2], 'Turn 3: the order number ends with "one".');
  await submit('sam', 'call-transcripts', calls[0], 1, { turns: turnsOf('call-01') });
  await review('wen', 'call-transcripts', calls[0], 2, 'pass', [0, 1, 2, 3]);
  await submit('sam', 'call-transcripts', calls[1], 0, { turns: turnsOf('call-02', { 2: 'Yes, it blinks red and then comes back.' }) });
  await review('wen', 'call-transcripts', calls[1], 1, 'fail', [0, 1, 2], 'Turn 3 leaves out "for a minute". Write every word you hear.');

  // Code: mia's first answer passes, her second is wrong and returned, her fourth waits for review.
  const code = await setUp('code-correctness', { mia: [0, 1, 2, 3], lin: [4, 5] });
  await submit('mia', 'code-correctness', code[0], 0, {
    verdict: 'buggy',
    reason: 'Line 6: range(n - 1) runs one step too few, so fib(1) returns 0 instead of 1.',
  });
  await review('kai', 'code-correctness', code[0], 1, 'pass', [0, 1]);
  await submit('mia', 'code-correctness', code[1], 0, { verdict: 'buggy', reason: 'Line 8 divides by the length, which fails for an empty list.' });
  await review('kai', 'code-correctness', code[1], 1, 'fail', [], 'Lines 3-4 already raise ValueError for an empty list, so the code is correct.');
  await submit('mia', 'code-correctness', code[3], 0, {
    verdict: 'correct',
    reason: 'It keeps only letters and digits, lowercases them and compares from both ends. An empty string or a single letter returns True.',
  });

  // Rating: one answer scored and passed.
  const rating = await setUp('llm-rating', { mia: [0, 1, 2, 3] });
  await submit('mia', 'llm-rating', rating[0], 0, {
    accuracy: 5,
    helpfulness: 5,
    clarity: 4,
    rationale: 'Correct count of 206 with useful context about fused bones; a little long for a simple question.',
  });
  await review('kai', 'llm-rating', rating[0], 1, 'pass', [0, 1]);

  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    throw new Error('npm run screenshots needs Google Chrome. Install it and run again.');
  }
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  mkdirSync(out, { recursive: true });
  const login = async (user) => {
    await page.goto(`${base}/login`);
    await page.getByTestId(`login-${user}`).click();
    await page.waitForURL(`${base}/`);
  };
  const ready = async () => {
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.complete || new Promise((r) => (img.onload = img.onerror = r)))));
    const waves = page.locator('[data-testid^=waveform-]');
    for (const wave of await waves.all()) await wave.and(page.locator('[data-ready]')).waitFor();
    await page.waitForTimeout(300);
  };
  const shot = async (name, options = {}) => {
    await ready();
    await page.screenshot({ path: path.join(out, `${name}.png`), ...options });
    console.log(`  docs/screenshots/${name}.png`);
  };

  console.log('Saving screenshots:');
  await login('sam');
  await page.locator('[data-testid^=todo-]').first().waitFor();
  await shot('portal', { clip: { x: 0, y: 0, width: 1400, height: 420 } });

  await page.goto(`${base}/p/call-transcripts/work/tasks/${calls[1]}`);
  await page.getByTestId('rework-banner').waitFor();
  await ready();
  await page.getByTestId('region-turns-2').click({ position: { x: 30, y: 18 } });
  await shot('audio-worker', { fullPage: true });

  await page.goto(`${base}/p/street-objects/review/tasks/${street[1]}`);
  await shot('image-review', { fullPage: true });

  await login('wen');
  await page.goto(`${base}/p/street-objects/work/tasks/${street[0]}`);
  await page.getByTestId('rework-banner').waitFor();
  await shot('image-worker', { fullPage: true });

  await login('mia');
  await page.goto(`${base}/p/code-correctness/work/tasks/${code[2]}`);
  await page.getByTestId('control-verdict').getByRole('radio', { name: 'buggy', exact: true }).check();
  await page
    .getByTestId('control-reason')
    .fill('Line 1: the default list is shared between calls, so tags added in one call show up in the next.');
  await shot('code-worker', { fullPage: true });

  await login('kai');
  await page.goto(`${base}/p/code-correctness/review/tasks/${code[3]}`);
  await shot('code-review', { fullPage: true });

  await login('ada');
  await page.goto(`${base}/p/call-transcripts/admin`);
  await page.getByTestId('count-passed').waitFor();
  await shot('admin-overview', { fullPage: true });
  await page.goto(`${base}/p/call-transcripts/admin/tasks/${calls[0]}`);
  await page.getByTestId('event-timeline').waitFor();
  await shot('task-history', { fullPage: true });
  await page.goto(`${base}/p/call-transcripts/admin?tab=definition`);
  await page.getByTestId('definition-version').waitFor();
  await shot('definition', { fullPage: true });

  if (problems.length) throw new Error(`The pages logged errors:\n${problems.join('\n')}`);
  console.log('Done.');
  await finish(0);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  await finish(1);
}
