// `npm run e2e`: start the app on a free port with a throwaway database and use
// it in Chrome the way people do, signing in through the form. In each of the
// three required projects, the admin goes through the guided setup: import the
// items, then give the tasks to one worker. Then one task goes through submit,
// return with a comment, fix and pass, done by that project's own worker and
// reviewer. Along the way it checks that the steps of a task tick as they are
// answered, that boxes stay on the photo at three window widths, that audio
// segments can be marked by dragging or with Mark start and Mark end (buttons or
// keys), that a returned audio task keeps every segment and its transcript, that
// an admin can make a new project from a copy of another, and that no page logs
// an error. Prints every check and exits with 1 if any fails. Needs Google Chrome.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEMO_PASSWORD, demoEmail } from './demo-accounts.mjs';
import { root, withApp } from './temp-app.mjs';

const projectFile = (...parts) => path.join(root, 'projects', ...parts);

/** Length of a PCM WAV file in seconds, from its fmt and data chunks. */
function wavSeconds(file) {
  const wav = readFileSync(file);
  let rate = 0;
  let frameBytes = 0;
  for (let offset = 12; offset + 8 <= wav.length; ) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      rate = wav.readUInt32LE(offset + 12);
      frameBytes = wav.readUInt16LE(offset + 20);
    } else if (id === 'data' && rate) {
      return size / frameBytes / rate;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error(`cannot read the length of ${file}`);
}

await withApp('npm run e2e', async ({ base, chrome }) => {
  const browser = await chrome();
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  const problems = [];
  page.on('console', (m) => {
    if (!['error', 'warning'].includes(m.type())) return;
    // The wrong-password check gets a 401 from POST /api/session on purpose, and Chrome logs every failed request.
    if (m.text().includes('status of 401') && new URL(m.location().url).pathname === '/api/session') return;
    problems.push(`${m.type()}: ${m.text()} (${m.location().url})`);
  });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

  let passed = 0;
  let failed = 0;
  const check = (ok, what) => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
    if (ok) passed++;
    else failed++;
  };
  const flat = (s) => s.replace(/\s+/g, ' ').trim();
  const pause = (ms = 200) => page.waitForTimeout(ms);

  /** Sign out of the current account from the account menu, then sign in as `user` with the form. */
  let signedIn = false;
  async function login(user) {
    if (signedIn) {
      await page.getByTestId('user-menu').click();
      await page.getByTestId('sign-out').click();
    } else {
      await page.goto(`${base}/`);
      await page.getByTestId('login-email').waitFor();
      check(new URL(page.url()).pathname === '/login', 'signed out, the app opens on the sign-in page');
      await page.getByTestId('login-email').fill(demoEmail(user));
      await page.getByTestId('login-password').fill('not the password');
      await page.getByTestId('login-submit').click();
      await page.getByTestId('login-error').waitFor();
      check(true, 'a wrong password is refused with a message');
    }
    await page.getByTestId('login-email').fill(demoEmail(user));
    await page.getByTestId('login-password').fill(DEMO_PASSWORD);
    await page.getByTestId('login-submit').click();
    await page.waitForURL(`${base}/`);
    await page.getByTestId('project-list').waitFor();
    signedIn = true;
  }
  /** The task as the API returns it to the signed-in user. */
  const detail = (project, id) =>
    page.evaluate(async ([p, t]) => (await fetch(`/api/projects/${p}/tasks/${t}`)).json(), [project, id]);
  const leftTask = (id) => page.waitForURL((url) => !url.pathname.endsWith(`/tasks/${id}`));

  /**
   * As ada, through the guided setup: import the items (which makes their tasks),
   * then give every task to one worker. Returns item id -> task id.
   */
  async function setUp(project, worker) {
    await login('ada');
    await page.getByTestId(`next-${project}`).click();
    await page.waitForURL(new RegExp(`/p/${project}/admin\\?view=setup$`));
    await page.getByTestId('import').click();
    await page.getByTestId('pick-workers').waitFor();
    for (const box of await page.locator('[data-testid=pick-workers] input[type=checkbox]').all()) {
      const id = (await box.getAttribute('data-testid')).replace('pick-', '');
      if ((id === worker) !== (await box.isChecked())) await box.click();
    }
    const share = flat(await page.getByTestId(`share-${worker}`).innerText());
    await page.getByTestId('assign-all').click();
    await page.getByTestId('setup-done').waitFor();
    const { tasks } = await page.evaluate(async (p) => (await fetch(`/api/projects/${p}/admin/tasks`)).json(), project);
    check(tasks.length > 0 && tasks.every((t) => t.workerId === worker), `${project}: setup imported ${tasks.length} items and gave ${share} to ${worker}`);
    return Object.fromEntries(tasks.map((t) => [t.itemId, t.id]));
  }

  /** Open the worker's next task from their list (returned ones come first) and check it is the expected one. */
  async function openNext(project, id, label) {
    await page.goto(`${base}/p/${project}/work`);
    const button = page.getByTestId('start-next');
    check(flat(await button.innerText()) === label, `the worker's list offers "${label}"`);
    await button.click();
    await page.waitForURL(new RegExp(`/work/tasks/${id}$`));
  }
  async function openReview(project, id) {
    await page.goto(`${base}/p/${project}/review`);
    await page.getByTestId('review-next').click();
    await page.waitForURL(new RegExp(`/review/tasks/${id}$`));
  }
  async function decide(id, decision, checked, comment = '') {
    for (const i of checked) await page.getByTestId(`check-${i}`).check();
    if (comment) await page.getByTestId('review-comment-input').fill(comment);
    await page.getByTestId(decision === 'pass' ? 'review-pass' : 'review-return').click();
    await leftTask(id);
  }

  // ---------- Image: Wen boxes a photo, Sam reviews ----------
  {
    const P = 'street-objects';
    const id = (await setUp(P, 'wen'))['street-01'];
    const photo = () => page.getByTestId('image-photo');
    const imageReady = () =>
      page.locator('[data-testid=image-photo] img').evaluate((img) => img.complete || new Promise((r) => (img.onload = r)));
    async function drawBox(x, y, w, h) {
      const b = await photo().boundingBox();
      const px = (p) => b.x + (b.width * p) / 100;
      const py = (p) => b.y + (b.height * p) / 100;
      await page.mouse.move(px(x), py(y));
      await page.mouse.down();
      await page.mouse.move(px(x + w / 2), py(y + h / 2), { steps: 4 });
      await page.mouse.move(px(x + w), py(y + h), { steps: 4 });
      await page.mouse.up();
    }
    /** Largest gap in px between each box on screen and where its saved percentages put it on the photo. */
    async function misalignment(saved) {
      const img = await page.locator('[data-testid=image-photo] img').boundingBox();
      const shown = await page.locator('[data-testid=image-photo] .bbox').evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        }),
      );
      if (shown.length !== saved.length) return Infinity;
      let worst = 0;
      shown.forEach((box, i) => {
        const s = saved[i];
        const want = [img.x + (img.width * s.x) / 100, img.y + (img.height * s.y) / 100, (img.width * s.width) / 100, (img.height * s.height) / 100];
        worst = Math.max(worst, ...box.map((v, k) => Math.abs(v - want[k])));
      });
      return worst;
    }
    async function alignedAtWidths(saved, where) {
      for (const [width, height] of [[960, 900], [1800, 1100], [1400, 1000]]) {
        await page.setViewportSize({ width, height });
        await pause(300);
        const gap = await misalignment(saved);
        check(gap <= 1, `${where}: the boxes sit on the photo at ${width}px wide (largest gap ${gap.toFixed(2)}px)`);
      }
    }

    await login('wen');
    await openNext(P, id, 'Start labeling');
    await imageReady();
    const step = (name) => page.getByTestId(`step-${name}`).getAttribute('data-state');
    check((await step('objects')) === 'current' && (await step('note')) === 'optional', 'a new task starts at step 1; the note is optional');
    await page.getByTestId('submit-task').click();
    check((await step('objects')) === 'error', 'submitting with no box marks step 1');
    await page.keyboard.press('1');
    await drawBox(58.9, 32.4, 13.0, 45.1);
    await drawBox(65.6, 33.2, 12.5, 48.3);
    await page.keyboard.press('3');
    await drawBox(48.1, 51.7, 37.8, 35.3);
    check((await step('objects')) === 'done', 'with boxes drawn, step 1 shows a tick');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');
    await leftTask(id);
    let d = await detail(P, id);
    const round1 = d.rounds[0].result.objects;
    check(d.task.status === 'submitted' && round1.map((b) => b.label).join() === 'person,person,bicycle', 'Wen drew and submitted 3 boxes: person, person, bicycle');

    await login('sam');
    await openReview(P, id);
    await imageReady();
    await alignedAtWidths(round1, 'review');
    const comment = 'There are two bicycles: the one behind the first needs its own box.';
    await decide(id, 'fail', [1, 2], comment);
    d = await detail(P, id);
    check(d.task.status === 'returned' && d.task.workerId === 'wen', 'Sam returned it, and it is still assigned to Wen');

    await login('wen');
    await openNext(P, id, 'Fix returned task');
    await imageReady();
    check(flat(await page.getByTestId('rework-banner').innerText()).includes(comment), "the returned task shows Sam's comment");
    await alignedAtWidths(round1, 'rework');
    await page.keyboard.press('3');
    await drawBox(45.8, 51.7, 36.5, 33.0);
    await page.getByTestId('submit-task').click();
    await leftTask(id);

    await login('sam');
    await openReview(P, id);
    await imageReady();
    const changed = flat(await page.getByTestId('changed-since').innerText());
    check(changed.includes('box 4 added'), `the reviewer sees what changed: ${changed}`);
    await decide(id, 'pass', [0, 1, 2]);
    d = await detail(P, id);
    check(d.task.status === 'passed' && d.rounds.length === 2 && d.rounds[1].result.objects.length === 4, 'passed after 2 rounds, with 4 boxes');
  }

  // ---------- Audio: Sam marks the turns of a call and writes them down, Wen reviews ----------
  {
    const P = 'call-transcripts';
    const id = (await setUp(P, 'sam'))['call-01'];
    const key = JSON.parse(readFileSync(projectFile(P, 'data', 'answer-key.json'), 'utf8')).find((k) => k.id === 'call-01');
    const seconds = wavSeconds(projectFile(P, 'media', 'call-01.wav'));
    const ready = () => page.locator('[data-testid=waveform-call][data-ready]').waitFor();
    const segmentRows = () => page.locator('[data-testid^=region-turns-]:not([data-testid$=answers])').count();
    async function drag(from, to) {
      const b = await page.locator('[data-testid=waveform-call] [part~=wrapper]').boundingBox();
      const x = (t) => b.x + (b.width * t) / seconds;
      const y = b.y + b.height / 2;
      await page.mouse.move(x(from), y);
      await page.mouse.down();
      await page.mouse.move(x((from + to) / 2), y, { steps: 5 });
      await page.mouse.move(x(to), y, { steps: 5 });
      await page.mouse.up();
    }
    // Without dragging: click where the turn starts, press Mark start (or [), click where it ends, press Mark end (or ]).
    async function mark(from, to, keys) {
      const b = await page.locator('[data-testid=waveform-call] [part~=wrapper]').boundingBox();
      const x = (t) => b.x + (b.width * t) / seconds;
      const y = b.y + b.height / 2;
      await page.mouse.click(x(from), y);
      if (keys) await page.keyboard.press('[');
      else await page.getByTestId('mark-start').click();
      if (!keys) {
        const line = page.locator('[data-testid=waveform-call] [data-testid=marked-start]');
        check(await line.waitFor({ timeout: 2000 }).then(() => true, () => false), 'Mark start shows a line where the segment will start');
      }
      await page.mouse.click(x(to), y);
      if (keys) await page.keyboard.press(']');
      else await page.getByTestId('mark-end').click();
    }

    await login('sam');
    await openNext(P, id, 'Start labeling');
    await ready();
    const misheard = "Sure, it's four seven two nine.";
    for (const [i, turn] of key.turns.entries()) {
      await page.getByTestId('labels-turns').getByRole('button', { name: turn.speaker, exact: true }).click();
      if (i === 1 || i === 3) {
        await mark(turn.start, turn.end, i === 3);
        check((await segmentRows()) === i + 1, i === 1 ? 'Mark start and Mark end add a segment without dragging' : 'the [ and ] keys add a segment too');
      } else await drag(turn.start, turn.end);
      await pause(150);
      await page.getByTestId('control-transcript').fill(i === 2 ? misheard : turn.text);
    }
    await page.getByTestId('submit-task').click();
    await leftTask(id);
    // The app opens Sam's next call. Let it load: leaving a page while its audio
    // is still downloading makes the player log a warning.
    await ready();
    let d = await detail(P, id);
    const turns1 = d.rounds[0].result.turns;
    const gap = Math.max(...turns1.flatMap((t, i) => [Math.abs(t.start - key.turns[i].start), Math.abs(t.end - key.turns[i].end)]));
    check(turns1.length === key.turns.length && turns1.every((t, i) => t.label === key.turns[i].speaker), `Sam submitted ${turns1.length} turns with the right speakers`);
    check(gap < 0.05, `segments marked with the mouse are within ${gap.toFixed(3)}s of the real turns`);

    await login('wen');
    await openReview(P, id);
    await ready();
    check((await segmentRows()) === key.turns.length, 'the reviewer sees every turn');
    const comment = 'Turn 3: the order number ends with "one".';
    await decide(id, 'fail', [0, 1, 2], comment);
    d = await detail(P, id);
    check(d.task.status === 'returned' && d.task.workerId === 'sam', 'Wen returned it, and it is still assigned to Sam');

    await login('sam');
    await openNext(P, id, 'Fix returned task');
    await ready();
    check(flat(await page.getByTestId('rework-banner').innerText()).includes(comment), "the returned task shows Wen's comment");
    check((await segmentRows()) === turns1.length, `all ${turns1.length} segments are back`);
    const previews = await Promise.all(turns1.map(async (_, i) => flat(await page.getByTestId(`region-turns-${i}-answers`).innerText())));
    check(previews.every((p, i) => p.includes(turns1[i].transcript)), 'every segment still has its transcript');
    await page.getByTestId('region-turns-2').click({ position: { x: 30, y: 18 } });
    await pause();
    check((await page.getByTestId('control-transcript').inputValue()) === misheard, 'selecting segment 3 shows what Sam wrote before');
    await page.getByTestId('control-transcript').fill(key.turns[2].text);
    await page.getByTestId('submit-task').click();
    await leftTask(id);
    await ready();
    d = await detail(P, id);
    const turns2 = d.rounds[1].result.turns;
    const sameSegments = turns2.every((t, i) => t.id === turns1[i].id && t.start === turns1[i].start && t.end === turns1[i].end && t.label === turns1[i].label);
    const changedTexts = turns2.filter((t, i) => t.transcript !== turns1[i].transcript).length;
    check(sameSegments && changedTexts === 1 && turns2[2].transcript === key.turns[2].text, 'round 2 keeps the segments and changes only the text of turn 3');

    await login('wen');
    await openReview(P, id);
    await ready();
    const changed = flat(await page.getByTestId('changed-since').innerText());
    check(changed.includes('segment 3 changed'), `the reviewer sees what changed: ${changed}`);
    await decide(id, 'pass', [0, 1, 2, 3]);
    d = await detail(P, id);
    check(d.task.status === 'passed' && d.rounds.length === 2, 'passed after 2 rounds');
  }

  // ---------- Code: Mia judges a function, Kai reviews ----------
  {
    const P = 'code-correctness';
    const id = (await setUp(P, 'mia'))['fib'];
    const verdict = (name) => page.getByTestId('control-verdict').getByRole('radio', { name, exact: true });

    await login('mia');
    await openNext(P, id, 'Start labeling');
    await verdict('correct').check();
    const first = 'It checks for negative n and adds the last two numbers each step.';
    await page.getByTestId('control-reason').fill(first);
    await page.getByTestId('submit-task').click();
    await leftTask(id);

    await login('kai');
    await openReview(P, id);
    const comment = 'fib(1) returns 0: range(n - 1) on line 6 runs one step too few.';
    await decide(id, 'fail', [], comment);
    let d = await detail(P, id);
    check(d.task.status === 'returned' && d.task.workerId === 'mia', 'Kai returned it, and it is still assigned to Mia');

    await login('mia');
    await openNext(P, id, 'Fix returned task');
    check(flat(await page.getByTestId('rework-banner').innerText()).includes(comment), "the returned task shows Kai's comment");
    const kept = (await verdict('correct').isChecked()) && (await page.getByTestId('control-reason').inputValue()) === first;
    check(kept, "Mia's earlier verdict and reason are filled in");
    await verdict('buggy').check();
    await page.getByTestId('control-reason').fill('Line 6: range(n - 1) runs one step too few, so fib(1) returns 0 instead of 1.');
    await page.getByTestId('submit-task').click();
    await leftTask(id);

    await login('kai');
    await openReview(P, id);
    const changed = flat(await page.getByTestId('changed-since').innerText());
    check(changed.includes('Is the code correct?'), `the reviewer sees what changed: ${changed}`);
    await decide(id, 'pass', [0, 1]);
    d = await detail(P, id);
    check(d.task.status === 'passed' && d.rounds.length === 2, 'passed after 2 rounds');
  }

  // ---------- Admin: progress on the portal ----------
  console.log('\nadmin');
  await login('ada');
  for (const P of ['street-objects', 'call-transcripts', 'code-correctness']) {
    const card = flat(await page.getByTestId(`todo-${P}`).innerText());
    check(/^1 \/ \d+ passed$/.test(card), `ada's home page, ${P}: ${card}`);
  }

  // ---------- New project: a copy of Street objects with other labels ----------
  console.log('\nnew project');
  await page.getByTestId('new-project').click();
  await page.getByTestId('template-street-objects').click();
  const editor = page.getByTestId('yaml-editor');
  const yaml = await editor.inputValue();
  check(yaml.includes('name: Street objects copy'), 'the copy starts from the Street objects definition');
  await editor.fill(yaml.replace('labels: [person, car, bicycle, dog]', 'labels: [cat, dog]').replace(/^name: .*$/m, 'name: Street cats'));
  await page.getByTestId('yaml-ok').waitFor();
  const chips = await page
    .locator('[data-testid=preview] [data-testid=labels-objects] button')
    .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')));
  check(chips.join() === 'cat,dog', `the preview shows the new labels: ${chips.join(', ')}`);
  await page.getByTestId('to-data').click();
  const newId = await page.getByTestId('project-id').inputValue();
  check(newId === 'street-cats', `the id comes from the name: ${newId}`);
  await page.getByTestId('create-project').click();
  await page.waitForURL(new RegExp(`/p/${newId}/admin\\?view=setup$`));
  await page.getByTestId('import').click();
  await page.getByTestId('pick-workers').waitFor();
  check(await page.getByTestId('nav-street-cats').isVisible(), 'the new project is in the sidebar, at its setup');
  check(problems.length === 0, `no page logged an error or warning${problems.length ? `: ${problems.join(' | ')}` : ''}`);

  console.log(failed ? `\n${failed} of ${passed + failed} checks failed.` : `\nAll ${passed} checks passed.`);
  return failed ? 1 : 0;
});
