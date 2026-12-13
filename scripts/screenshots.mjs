// `npm run screenshots`: start the app on a free port with a throwaway
// database, put tasks into different states through the API (as the admin,
// workers and reviewers of the repo projects), sign in as each of them, and
// save the README screenshots to docs/screenshots/. Needs Google Chrome.
//
// Drawing boxes and segments by hand is not covered here (npm run e2e does
// that): the states come from the API, so the pages show real saved answers.
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DEMO_PASSWORD, demoEmail } from './demo-accounts.mjs';
import { root, withApp } from './temp-app.mjs';

const out = path.join(root, 'docs', 'screenshots');

await withApp('npm run screenshots', async ({ base, chrome }) => {
  /** Sign in once per user and keep the session cookie. */
  const cookies = new Map();
  const cookieOf = async (user) => {
    if (!cookies.has(user)) {
      const res = await fetch(base + '/api/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: demoEmail(user), password: DEMO_PASSWORD }),
      });
      if (!res.ok) throw new Error(`sign-in as ${user}: ${res.status}`);
      cookies.set(user, res.headers.get('set-cookie').split(';')[0]);
    }
    return cookies.get(user);
  };
  /** Call the API as a user; stop on any error, since every step must work. */
  const as = (user) => async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { cookie: await cookieOf(user), 'content-type': 'application/json' },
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

  const browser = await chrome();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  mkdirSync(out, { recursive: true });
  /** Sign in through the form, as people do, after dropping the previous session. */
  const login = async (user) => {
    await page.context().clearCookies();
    await page.goto(`${base}/login`);
    await page.getByTestId('login-email').fill(demoEmail(user));
    await page.getByTestId('login-password').fill(DEMO_PASSWORD);
    await page.getByTestId('login-submit').click();
    await page.waitForURL(`${base}/`);
    await page.getByTestId('project-list').waitFor();
  };
  const ready = async () => {
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.complete || new Promise((r) => (img.onload = img.onerror = r)))));
    const waves = page.locator('[data-testid^=waveform-]');
    for (const wave of await waves.all()) await wave.and(page.locator('[data-ready]')).waitFor();
    await page.waitForTimeout(300);
  };
  /**
   * The page from the top, in a window as tall as what is on it (at least 480px), so nothing is cut
   * off and the sidebar reaches the bottom. A taller window can show more of a panel, so measure again
   * until the height holds.
   */
  const shot = async (name) => {
    await ready();
    for (let pass = 0; pass < 4; pass++) {
      const height = await page.evaluate(() => {
        window.scrollTo(0, 0);
        const main = document.querySelector('.mantine-AppShell-main');
        if (!main) return null; // the sign-in page fills the window by itself
        // Three levels down reaches the cards; deeper parts can be scrolled out of sight inside them.
        const cards = main.querySelectorAll(':scope > *, :scope > * > *, :scope > * > * > *');
        const parts = [...cards, ...document.querySelectorAll('.mantine-AppShell-navbar a, .mantine-AppShell-navbar button')];
        return Math.ceil(Math.max(...parts.map((el) => el.getBoundingClientRect().bottom)) + 40);
      });
      const size = page.viewportSize();
      if (height === null || Math.max(480, height) === size.height) break;
      await page.setViewportSize({ width: size.width, height: Math.max(480, height) });
      await page.waitForTimeout(200);
    }
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    await page.setViewportSize({ width: 1400, height: 900 });
    console.log(`  docs/screenshots/${name}.png`);
  };

  console.log('Saving screenshots:');
  await page.goto(`${base}/login`);
  await page.getByTestId('login-email').waitFor();
  await shot('sign-in');

  // Sam labels calls and reviews photos.
  await login('sam');
  await shot('home');
  await page.goto(`${base}/p/call-transcripts/work/tasks/${calls[1]}`);
  await page.getByTestId('rework-banner').waitFor();
  await ready();
  await page.getByTestId('region-turns-2').click({ position: { x: 30, y: 18 } });
  await shot('audio-worker');
  await page.goto(`${base}/p/street-objects/review/tasks/${street[1]}`);
  await page.getByTestId('check-0').check();
  await page.getByTestId('check-1').check();
  await shot('image-review');

  await login('wen');
  await page.goto(`${base}/p/street-objects/work/tasks/${street[0]}`);
  await page.getByTestId('rework-banner').waitFor();
  await shot('image-worker');

  await login('mia');
  await page.goto(`${base}/p/code-correctness/work/tasks/${code[2]}`);
  await page.getByTestId('control-verdict').getByRole('radio', { name: 'buggy', exact: true }).check();
  await shot('code-worker');

  await login('kai');
  await page.goto(`${base}/p/code-correctness/review/tasks/${code[3]}`);
  await shot('code-review');

  // Ada runs every project: street objects still has tasks to hand out.
  await login('ada');
  await page.goto(`${base}/p/street-objects/admin?view=setup`);
  await page.getByTestId('pick-workers').waitFor();
  await shot('admin-setup');
  await page.goto(`${base}/p/call-transcripts/admin?view=progress`);
  await page.getByTestId('worker-table').waitFor();
  await shot('admin-progress');
  await page.goto(`${base}/p/call-transcripts/admin/tasks/${calls[0]}`);
  await page.getByTestId('event-timeline').waitFor();
  await shot('task-history');
  await page.goto(`${base}/p/call-transcripts/admin?view=definition`);
  await page.getByTestId('definition-version').waitFor();
  await shot('definition');
  await page.goto(`${base}/new`);
  await page.getByTestId('template-street-objects').click();
  const editor = page.getByTestId('yaml-editor');
  await editor.fill((await editor.inputValue()).replace('labels: [person, car, bicycle, dog]', 'labels: [cat, dog]').replace(/^name: .*$/m, 'name: Street cats'));
  await page.getByTestId('yaml-ok').waitFor();
  await editor.blur();
  await editor.evaluate((el) => (el.scrollTop = 0));
  await shot('new-project');

  if (problems.length) throw new Error(`The pages logged errors:\n${problems.join('\n')}`);
  console.log('Done.');
});
