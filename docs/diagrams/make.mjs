// Draws the README diagrams as plain SVG files, so they can be changed as text.
// Run: node docs/diagrams/make.mjs   (writes next to this file)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.argv[2] ?? path.dirname(fileURLToPath(import.meta.url));
mkdirSync(OUT, { recursive: true });

const FONT = 'Helvetica, Arial, sans-serif';
const MONO = "Menlo, Consolas, 'DejaVu Sans Mono', monospace";
const C = {
  ink: '#1f2328',
  muted: '#59636e',
  line: '#d1d9e0',
  arrow: '#59636e',
  white: '#ffffff',
  page: '#ffffff',
  blue: { stroke: '#0969da', fill: '#f3f8ff', title: '#0550ae' },
  gray: { stroke: '#818b98', fill: '#f6f8fa', title: '#1f2328' },
  purple: { stroke: '#8250df', fill: '#faf5ff', title: '#6639ba', box: '#ffffff' },
  green: { stroke: '#1a7f37', fill: '#f2fbf4', title: '#116329' },
  amber: { stroke: '#bf8700', fill: '#fff8e1', title: '#7d4e00' },
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

class Svg {
  constructor(width, title, desc) {
    this.w = width;
    this.title = title;
    this.desc = desc;
    this.parts = [];
    this.n = 0;
  }
  add(s) {
    this.parts.push(s);
  }
  rect(x, y, w, h, { fill = C.white, stroke = C.line, rx = 8, sw = 1, dash = null } = {}) {
    const id = `b${this.n++}`;
    this.add(
      `<rect id="${id}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`,
    );
    return id;
  }
  text(x, y, s, { size = 13, weight = 400, fill = C.ink, anchor = 'start', mono = false, box = 'canvas', bg = false } = {}) {
    const fam = mono ? MONO : FONT;
    this.add(
      `<text x="${x}" y="${y}" xml:space="preserve" font-family="${fam}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}" data-box="${box}"${bg ? ' stroke="#ffffff" stroke-width="5" stroke-linejoin="round" paint-order="stroke"' : ''}>${esc(s)}</text>`,
    );
  }
  line(x1, y1, x2, y2, { stroke = C.arrow, sw = 1.5, head = true, dash = null, marker = 'ah' } = {}) {
    this.add(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}${head ? ` marker-end="url(#${marker})"` : ''}/>`,
    );
  }
  path(d, { stroke = C.arrow, sw = 1.5, head = true, marker = 'ah', dash = null } = {}) {
    this.add(
      `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ''}${head ? ` marker-end="url(#${marker})"` : ''}/>`,
    );
  }
  badge(cx, cy, n, fill = C.ink) {
    this.add(`<circle cx="${cx}" cy="${cy}" r="9" fill="${fill}"/>`);
    this.add(
      `<text x="${cx}" y="${cy + 4}" font-family="${FONT}" font-size="11" font-weight="700" fill="#ffffff" text-anchor="middle" data-box="canvas">${n}</text>`,
    );
  }
  render(height) {
    const markers = [
      ['ah', C.arrow],
      ['ahp', C.purple.stroke],
      ['ahg', C.green.stroke],
    ]
      .map(
        ([id, color]) =>
          `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${color}"/></marker>`,
      )
      .join('');
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${height}" viewBox="0 0 ${this.w} ${height}" role="img" aria-labelledby="t d">`,
      `<title id="t">${esc(this.title)}</title>`,
      `<desc id="d">${esc(this.desc)}</desc>`,
      `<defs>${markers}</defs>`,
      `<rect id="canvas" x="0.5" y="0.5" width="${this.w - 1}" height="${height - 1}" rx="12" fill="${C.page}" stroke="${C.line}"/>`,
      ...this.parts,
      '</svg>',
      '',
    ].join('\n');
  }
}

/* ---------------------------------------------------------------- system design */
function systemDesign() {
  const W = 880;
  const s = new Svg(
    W,
    'Annotation Platform Builder: system design',
    'The browser pages call one Node.js process over a JSON API. Every request passes an access check, then the workflow engine, which writes to one SQLite file. Project folders hold the YAML definitions and media. Numbered steps follow one task from setup to review.',
  );
  s.text(24, 36, 'Annotation Platform Builder: system design', { size: 18, weight: 700 });
  s.text(24, 56, 'One Node.js process and one SQLite file. The numbers follow one task from setup to review.', {
    size: 12.5,
    fill: C.muted,
  });

  const top = 74;
  const laneH = 470;
  const bot = top + laneH;
  // lanes
  const L1 = { x: 16, w: 252 };
  const L2 = { x: 300, w: 326 };
  const L3 = { x: 658, w: 206 };
  const lane1 = s.rect(L1.x, top, L1.w, laneH, { fill: C.blue.fill, stroke: C.blue.stroke, rx: 12 });
  const lane2 = s.rect(L2.x, top, L2.w, laneH, { fill: C.gray.fill, stroke: C.gray.stroke, rx: 12 });
  const lane3 = s.rect(L3.x, top, L3.w, laneH, { fill: C.green.fill, stroke: C.green.stroke, rx: 12 });
  s.text(L1.x + 14, top + 24, 'Browser', { size: 15, weight: 700, fill: C.blue.title, box: lane1 });
  s.text(L1.x + 14, top + 42, 'React 19 · Mantine · react-router', { size: 12, fill: C.muted, box: lane1 });
  s.text(L2.x + 14, top + 24, 'One Node.js 24 process', { size: 15, weight: 700, fill: C.gray.title, box: lane2 });
  s.text(L2.x + 14, top + 42, 'Express 5 · port 3000 · Vite serves the pages', { size: 12, fill: C.muted, box: lane2 });
  s.text(L3.x + 14, top + 24, 'Storage', { size: 15, weight: 700, fill: C.green.title, box: lane3 });
  s.text(L3.x + 14, top + 42, 'SQLite + project folders', { size: 12, fill: C.muted, box: lane3 });

  // browser boxes
  const bx = L1.x + 12;
  const bw = L1.w - 24;
  const roleBox = (y, title, line, badges) => {
    const id = s.rect(bx, y, bw, 46);
    s.text(bx + 10, y + 19, title, { weight: 700, box: id });
    s.text(bx + 10, y + 36, line, { size: 12, fill: C.muted, box: id });
    badges.forEach((n, i) => s.badge(bx + bw - 14 - (badges.length - 1 - i) * 22, y + 15, n));
    return y + 23;
  };
  const rows = [
    roleBox(top + 56, 'Login and portal', 'my projects and my role in each', [1]),
    roleBox(top + 112, 'Admin view', 'import, assign, follow progress', [2, 5]),
    roleBox(top + 168, 'Worker view', 'to do, returned, submit', [3]),
    roleBox(top + 224, 'Reviewer view', 'queue, checklist, pass or return', [4]),
  ];
  const ws = s.rect(bx, top + 286, bw, 100);
  s.text(bx + 10, top + 305, 'Workspace', { weight: 700, box: ws });
  s.text(bx + 10, top + 323, 'laid out from the definition:', { size: 12, fill: C.muted, box: ws });
  s.text(bx + 10, top + 341, 'image · waveform · text · code', { size: 12, fill: C.muted, box: ws });
  s.text(bx + 10, top + 359, 'boxes · segments · choice · text', { size: 12, fill: C.muted, box: ws });
  s.text(bx + 10, top + 377, 'one part per object and control', { size: 12, fill: C.muted, box: ws });
  const rules = s.rect(bx, top + 398, bw, 60, { fill: C.white, stroke: C.line, dash: '4 3' });
  s.text(bx + 10, top + 417, 'Answer rules (shared/, zod)', { weight: 700, box: rules });
  s.text(bx + 10, top + 435, 'checked here before sending,', { size: 12, fill: C.muted, box: rules });
  s.text(bx + 10, top + 451, 'and again by the server', { size: 12, fill: C.muted, box: rules });

  // server boxes
  const sx = L2.x + 12;
  const sw = L2.w - 24;
  const apiY = top + 56;
  const api = s.rect(sx, apiY, sw, 62);
  s.text(sx + 10, apiY + 19, 'HTTP API (JSON)', { weight: 700, box: api });
  s.badge(sx + sw - 14, apiY + 15, 1);
  s.text(sx + 10, apiY + 37, '/api/session   /api/portal', { size: 12, mono: true, box: api });
  s.text(sx + 10, apiY + 53, '/api/projects/:pid/…   /media/:pid/…', { size: 12, mono: true, box: api });
  const accY = apiY + 80;
  const acc = s.rect(sx, accY, sw, 46);
  s.text(sx + 10, accY + 19, 'Access check on every request', { weight: 700, box: acc });
  s.text(sx + 10, accY + 36, 'cookie → user → role in this project, else 403', { size: 12, fill: C.muted, box: acc });
  s.line(sx + sw / 2, apiY + 62, sx + sw / 2, accY - 1);

  const engY = accY + 64;
  const engH = 206;
  const eng = s.rect(sx, engY, sw, engH, { fill: C.purple.fill, stroke: C.purple.stroke, sw: 1.5 });
  s.line(sx + sw / 2, accY + 46, sx + sw / 2, engY - 1);
  s.text(sx + 10, engY + 21, 'Workflow engine (server/services)', { size: 14, weight: 700, fill: C.purple.title, box: eng });
  s.text(sx + 10, engY + 39, 'what Label Studio keeps for paid editions', { size: 12, fill: C.purple.title, box: eng });
  s.text(sx + 10, engY + 55, 'every change: 1 transaction (task + record + event)', { size: 12, fill: C.muted, box: eng });
  const cw = 128;
  const c1 = sx + 10;
  const c2 = sx + sw - 10 - cw;
  const r1 = engY + 70;
  const r2 = engY + 144;
  const ch = 50;
  const sub = (x, y, title, line, n) => {
    const id = s.rect(x, y, cw, ch, { stroke: C.purple.stroke });
    s.text(x + 9, y + 19, title, { weight: 700, box: id });
    s.text(x + 9, y + 37, line, { size: 12, fill: C.muted, box: id });
    s.badge(x + cw - 13, y + 14, n, C.purple.stroke);
  };
  sub(c1, r1, 'Assignment', 'import, assign', 2);
  sub(c2, r1, 'Submit', 'checks answers', 3);
  sub(c2, r2, 'Review', 'pass or return', 4);
  sub(c1, r2, 'History', 'rounds, rates', 5);
  s.line(c1 + cw + 1, r1 + ch / 2, c2 - 2, r1 + ch / 2, { stroke: C.purple.stroke, marker: 'ahp' });
  s.line(c2 + 40, r1 + ch + 1, c2 + 40, r2 - 2, { stroke: C.purple.stroke, marker: 'ahp' });
  s.line(c2 + 88, r2 - 1, c2 + 88, r1 + ch + 2, { stroke: C.purple.stroke, marker: 'ahp' });
  s.text(c2 + 48, r1 + ch + 16, 'pass', { size: 11, fill: C.purple.title });
  s.text(c2 + 96, r1 + ch + 16, 'fail', { size: 11, fill: C.purple.title });

  const regY = engY + engH + 14;
  const reg = s.rect(sx, regY, sw, 46);
  s.text(sx + 10, regY + 19, 'Project registry (startup)', { weight: 700, box: reg });
  s.text(sx + 10, regY + 36, 'every project.yaml checked, version hashed', { size: 12, fill: C.muted, box: reg });

  // storage
  const tx = L3.x + 12;
  const tw = L3.w - 24;
  const dbY = top + 56;
  const dbH = 236;
  s.add(
    `<path d="M${tx},${dbY + 10} a${tw / 2},10 0 0 1 ${tw},0 v${dbH - 20} a${tw / 2},10 0 0 1 ${-tw},0 z" fill="#ffffff" stroke="${C.green.stroke}" stroke-width="1.5"/>`,
  );
  s.add(`<path d="M${tx},${dbY + 10} a${tw / 2},10 0 0 0 ${tw},0" fill="none" stroke="${C.green.stroke}" stroke-width="1.5"/>`);
  const dbBox = s.rect(tx, dbY + 20, tw, dbH - 30, { fill: 'none', stroke: 'none' });
  s.text(tx + tw / 2, dbY + 42, 'SQLite', { weight: 700, anchor: 'middle', box: dbBox });
  s.text(tx + tw / 2, dbY + 59, 'storage/app.db', { size: 12, mono: true, anchor: 'middle', box: dbBox });
  ['items', 'tasks', 'annotations', 'reviews', 'events'].forEach((t, i) => {
    const y = dbY + 72 + i * 30;
    const id = s.rect(tx + 16, y, tw - 32, 22, { rx: 4, fill: C.green.fill, stroke: C.green.stroke });
    s.text(tx + tw / 2, y + 15, t, { size: 12, mono: true, anchor: 'middle', box: id });
  });
  const fY = dbY + dbH + 14;
  const files = s.rect(tx, fY, tw, bot - 12 - fY);
  s.text(tx + 10, fY + 19, 'projects/', { weight: 700, box: files });
  ['users.yaml', '<id>/project.yaml', '<id>/data/items.*', '<id>/media/'].forEach((t, i) =>
    s.text(tx + 10, fY + 39 + i * 17, t, { size: 12, mono: true, box: files }),
  );
  s.text(tx + 10, fY + 112, 'audio and images stay', { size: 12, fill: C.muted, box: files });
  s.text(tx + 10, fY + 128, 'here; the database keeps', { size: 12, fill: C.muted, box: files });
  s.text(tx + 10, fY + 144, 'only their paths', { size: 12, fill: C.muted, box: files });

  // connections
  const busX = L1.x + L1.w + 16;
  rows.forEach((y) => s.line(bx + bw, y, busX, y, { head: false }));
  s.line(busX, rows[0], busX, rows[3], { head: false });
  s.path(`M${busX},${rows[0]} V${apiY + 31} H${sx - 2}`);
  // engine -> sqlite
  const gx = L2.x + L2.w + 16;
  s.path(`M${sx + sw},${engY + 30} H${gx} V${dbY + 128} H${tx + 14}`, { stroke: C.green.stroke, marker: 'ahg' });
  // projects folder -> registry
  s.path(`M${tx},${regY + 23} H${sx + sw + 2}`, { stroke: C.green.stroke, marker: 'ahg' });

  // legend
  let y = bot + 34;
  s.text(24, y, 'Request flow', { size: 15, weight: 700 });
  s.text(W - 24, y, '…  stands for  /api/projects/:pid', { size: 12, fill: C.muted, anchor: 'end' });
  y += 12;
  const steps = [
    [1, 'Sign in and open a project; the page lays itself out from the definition', ['POST /api/session    GET /api/portal    GET /api/projects/:pid']],
    [2, 'Admin imports the items, creates one task per item and assigns them', ['POST …/admin/import    POST …/admin/tasks    POST …/admin/assign {taskIds, workerId}']],
    [
      3,
      'Worker opens a task and submits; the server checks the answer and the round',
      ['GET …/work/tasks    GET …/tasks/:tid (item, media URLs, every round)    GET /media/:pid/…', 'POST …/work/tasks/:tid/submit {seenRound, result}  →  tasks, annotations, events'],
    ],
    [
      4,
      'Reviewer passes or returns it; a returned task goes back to the same worker (step 3 again)',
      ['GET …/review/tasks    POST …/review/tasks/:tid {round, decision, checked, comment}  →  tasks, reviews, events'],
    ],
    [5, 'Admin follows progress, pass rates and every round of every task', ['GET …/admin/overview    GET …/admin/tasks    GET …/admin/definition (JSON Schema)']],
  ];
  for (const [n, label, apis] of steps) {
    y += 22;
    s.badge(33, y - 4, n);
    s.text(50, y, label, { size: 13, weight: 700 });
    for (const a of apis) {
      y += 18;
      s.text(50, y, a, { size: 12, mono: true, fill: '#424a53' });
    }
    y += 4;
  }
  return s.render(y + 22);
}

/* ---------------------------------------------------------------- review loop */
function reviewLoop() {
  const W = 880;
  const s = new Svg(
    W,
    'One task through the review loop',
    'Sequence of API calls and database writes: the worker submits round 1, the reviewer returns it with a comment, the same worker fixes it and submits round 2, the reviewer passes it. Each change is one transaction guarded by the status and the round.',
  );
  s.text(24, 36, 'One task through the review loop', { size: 18, weight: 700 });
  s.text(24, 56, 'What each click sends, and what the server writes.   …  stands for  /api/projects/:pid', { size: 12.5, fill: C.muted });
  const X = { br: 100, api: 380, eng: 566, db: 742 };
  const head = (x, w, title, line, col) => {
    const id = s.rect(x - w / 2, 72, w, 44, { fill: col.fill, stroke: col.stroke });
    s.text(x, 90, title, { weight: 700, anchor: 'middle', fill: col.title, box: id });
    s.text(x, 107, line, { size: 12, anchor: 'middle', fill: C.muted, box: id });
  };
  head(X.br, 176, 'Browser', 'worker or reviewer page', C.blue);
  head(X.api, 176, 'HTTP API', 'routes + access check', C.gray);
  head(X.eng, 150, 'Workflow engine', 'server/services', C.purple);
  head(X.db, 150, 'SQLite', 'storage/app.db', C.green);

  let y = 116;
  const lifeStart = y;
  const later = [];
  const boxX = X.eng + 36;
  const boxW = W - 16 - boxX;

  const call = (from, to, label, body, { dashed = false, mono = true } = {}) => {
    y += 32;
    const yy = y;
    const x1 = X[from];
    const x2 = X[to];
    const left = Math.min(x1, x2) + 10;
    later.push(() => {
      s.line(x1 + (x2 > x1 ? 1 : -1), yy, x2 + (x2 > x1 ? -3 : 3), yy, { dash: dashed ? '5 4' : null });
      s.text(left, yy - 7, label, { size: 12, mono, bg: true });
      if (body) s.text(left, yy + 16, body, { size: body.startsWith('{') ? 11 : 12, mono: body.startsWith('{'), fill: C.muted, bg: true });
    });
    if (body) y += 14;
    return yy;
  };
  const note = (text) => {
    y += 14;
    const yy = y;
    later.push(() => {
      const id = s.rect(X.br - 84, yy, 296, 26, { fill: C.blue.fill, stroke: C.blue.stroke, rx: 6 });
      s.text(X.br - 74, yy + 17, text, { size: 12, box: id });
    });
    y += 26;
  };
  const writes = (anchorY, lines, guard) => {
    const top = anchorY - 24;
    const h = 26 + lines.length * 17 + (guard ? 16 : 0);
    later.push(() => {
      s.line(X.eng + 1, top + h / 2, boxX - 3, top + h / 2, { stroke: C.green.stroke, marker: 'ahg' });
      const id = s.rect(boxX, top, boxW, h, { fill: C.green.fill, stroke: C.green.stroke, rx: 6 });
      s.text(boxX + 10, top + 17, 'one transaction', { size: 12, weight: 700, fill: C.green.title, box: id });
      lines.forEach((l, i) => s.text(boxX + 10, top + 35 + i * 17, l, { size: 12, mono: true, box: id }));
      if (guard) s.text(boxX + 10, top + 34 + lines.length * 17, guard, { size: 12, fill: C.muted, box: id });
    });
    return top + h;
  };
  const section = (label) => {
    y += 26;
    const yy = y;
    later.push(() => {
      s.add(`<line x1="16" y1="${yy}" x2="${W - 16}" y2="${yy}" stroke="${C.line}" stroke-width="1"/>`);
      const id = s.rect(24, yy - 11, label.length * 7.2 + 22, 22, { rx: 11, fill: C.ink, stroke: C.ink });
      s.text(35, yy + 4, label, { size: 12, weight: 700, fill: '#ffffff', box: id });
    });
    y += 4;
  };
  let end;

  section('Round 1');
  let a = call('br', 'api', 'Worker: POST …/work/tasks/1/submit', '{ seenRound: 0, result }');
  call('api', 'eng', 'submitAnnotation()', 'checks the answer, else 422');
  end = writes(a, ['UPDATE tasks → submitted, round 1', 'INSERT annotations (round 1)', 'INSERT events (submitted)'], 'only if still yours and still round 0');
  call('api', 'br', '200 { round: 1, next }', null, { dashed: true });
  y = Math.max(y, end);

  section('The reviewer returns it');
  a = call('br', 'api', 'Reviewer: POST …/review/tasks/1', '{ round: 1, decision: "fail", comment }');
  call('api', 'eng', 'reviewTask()', 'a fail needs a comment');
  end = writes(a, ['UPDATE tasks → returned', 'INSERT reviews (fail, comment)', 'INSERT events (returned)'], 'worker_id stays: same worker');
  y = Math.max(y, end);

  section('The same worker fixes it');
  call('br', 'api', 'Worker: GET …/tasks/1', null);
  call('api', 'br', 'item, media URLs, round 1 and the comment', null, { dashed: true, mono: false });
  note('The editor starts from the round 1 answer.');
  a = call('br', 'api', 'Worker: POST …/work/tasks/1/submit', '{ seenRound: 1, result }');
  call('api', 'eng', 'submitAnnotation()', 'checks the answer, else 422');
  end = writes(a, ['UPDATE tasks → submitted, round 2', 'INSERT annotations (round 2)', 'INSERT events (submitted)'], 'round 1 stays as it was');
  y = Math.max(y, end);

  section('The reviewer passes it');
  a = call('br', 'api', 'Reviewer: POST …/review/tasks/1', '{ round: 2, decision: "pass", checked }');
  call('api', 'eng', 'reviewTask()', 'a pass needs every check ticked');
  end = writes(a, ['UPDATE tasks → passed', 'INSERT reviews (pass)', 'INSERT events (passed)']);
  y = Math.max(y, end) + 20;

  for (const x of Object.values(X)) {
    s.add(`<line x1="${x}" y1="${lifeStart}" x2="${x}" y2="${y}" stroke="#afb8c1" stroke-width="1" stroke-dasharray="4 4"/>`);
  }
  for (const fn of later) fn();

  const gy = y + 16;
  const gh = 84;
  const gid = s.rect(16, gy, W - 32, gh, { fill: '#fff8f8', stroke: '#cf222e', rx: 8 });
  s.text(28, gy + 21, 'Guards: each UPDATE names the status and the round it expects', { size: 13, weight: 700, fill: '#a40e26', box: gid });
  s.text(28, gy + 41, 'A second tab still on round 1 sends seenRound 1 after round 2 went in: no row matches → 409 stale.', { size: 12, box: gid });
  s.text(28, gy + 59, 'Two reviewers decide the same round: the second finds no row → 409 already_reviewed.', { size: 12, box: gid });
  s.text(28, gy + 76, 'Nothing is written in either case, and reviews.annotation_id is UNIQUE, so the database also allows one decision per round.', { size: 12, fill: C.muted, box: gid });
  return s.render(gy + gh + 16);
}

/* ---------------------------------------------------------------- data model */
function dataModel() {
  const W = 880;
  const s = new Svg(
    W,
    'Data model: five tables',
    'items holds the raw data, tasks holds the current state of each task and is updated in place, annotations, reviews and events only ever get new rows.',
  );
  s.text(24, 36, 'Data model: five tables in one SQLite file', { size: 18, weight: 700 });
  s.text(24, 56, 'Every project uses the same tables. An answer is one JSON document shaped by the project’s controls.', {
    size: 12.5,
    fill: C.muted,
  });
  const card = (x, y, w, name, tag, col, cols) => {
    const h = 44 + cols.length * 18 + 8;
    const id = s.rect(x, y, w, h, { fill: '#ffffff', stroke: col.stroke, sw: 1.5 });
    s.add(`<path d="M${x},${y + 36} H${x + w}" stroke="${col.stroke}" stroke-width="1"/>`);
    s.add(`<rect x="${x + 0.75}" y="${y + 0.75}" width="${w - 1.5}" height="35" rx="7" fill="${col.fill}"/>`);
    s.text(x + 10, y + 16, name, { size: 13, weight: 700, mono: true, fill: col.title, box: id });
    s.text(x + 10, y + 30, tag, { size: 11.5, fill: col.title, box: id });
    cols.forEach(([c, note], i) => {
      s.text(x + 10, y + 56 + i * 18, c, { size: 12, mono: true, box: id });
      if (note) s.text(x + w - 10, y + 56 + i * 18, note, { size: 11.5, fill: C.muted, anchor: 'end', box: id });
    });
    return { x, y, w, h };
  };
  const top = 76;
  const items = card(16, top, 136, 'items', 'written once', C.gray, [
    ['project_id', 'PK'],
    ['id', 'PK'],
    ['data', 'JSON'],
    ['imported_at', ''],
  ]);
  const tasks = card(196, top, 214, 'tasks', 'one per item · updated in place', C.amber, [
    ['id', 'PK'],
    ['project_id, item_id', 'UNIQUE'],
    ['status', '5 values'],
    ['worker_id', ''],
    ['submit_count', '= rounds'],
    ['definition_version', ''],
    ['updated_at', ''],
  ]);
  const ann = card(454, top, 184, 'annotations', 'one per round · append only', C.green, [
    ['id', 'PK'],
    ['task_id, round', 'UNIQUE'],
    ['worker_id', ''],
    ['result', 'JSON'],
    ['submitted_at', ''],
  ]);
  const rev = card(682, top, 182, 'reviews', 'one per round · append only', C.green, [
    ['id', 'PK'],
    ['annotation_id', 'UNIQUE'],
    ['reviewer_id', ''],
    ['decision', 'pass / fail'],
    ['comment', ''],
    ['failed_checks', 'JSON'],
  ]);
  const ev = card(196, top + 222, 442, 'events', 'one per change · append only · the activity log', C.green, [
    ['task_id, actor_id', ''],
    ['type', 'submitted, returned, passed, … (7 kinds)'],
    ['from_status → to_status', ''],
    ['detail', 'JSON, e.g. {"round": 2}'],
  ]);
  // relations
  const rel = (x1, y1, x2, y2, label, lx, ly) => {
    s.line(x1, y1, x2, y2, { stroke: '#8c959f', sw: 1.2 });
    s.text(lx, ly, label, { size: 11.5, fill: C.muted, anchor: 'middle' });
  };
  rel(tasks.x - 2, top + 64, items.x + items.w + 3, top + 64, '1 : 1', (items.x + items.w + tasks.x) / 2, top + 56);
  rel(ann.x - 2, top + 64, tasks.x + tasks.w + 3, top + 64, 'n : 1', (tasks.x + tasks.w + ann.x) / 2, top + 56);
  rel(rev.x - 2, top + 64, ann.x + ann.w + 3, top + 64, '1 : 1', (ann.x + ann.w + rev.x) / 2, top + 56);
  rel(tasks.x + 98, ev.y - 2, tasks.x + 98, tasks.y + tasks.h + 3, 'n : 1', tasks.x + 120, ev.y - 14);
  // legend
  const ly = ev.y + ev.h + 26;
  const key = (x, col, label) => {
    s.add(`<rect x="${x}" y="${ly - 11}" width="14" height="14" rx="3" fill="${col.fill}" stroke="${col.stroke}"/>`);
    s.text(x + 20, ly, label, { size: 12, fill: C.muted });
  };
  key(24, C.gray, 'written once');
  key(140, C.amber, 'current state, changed in place');
  key(370, C.green, 'history, rows are only ever added');
  return s.render(ly + 20);
}

const files = { 'system-design.svg': systemDesign(), 'review-loop.svg': reviewLoop(), 'data-model.svg': dataModel() };
for (const [name, svg] of Object.entries(files)) writeFileSync(path.join(OUT, name), svg);
console.log('wrote', Object.keys(files).join(', '), 'to', OUT);
