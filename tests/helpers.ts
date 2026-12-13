import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { createApp } from '../server/app';
import { makeSessionToken, SESSION_COOKIE, SHORT_SESSION_MS } from '../server/auth';
import type { AppContext } from '../server/context';
import { openDb } from '../server/db';
import { loadRegistry } from '../server/projects/registry';

export const REPO_PROJECTS = path.resolve(import.meta.dirname, '..', 'projects');

/**
 * The demo has one account per role. The tests need a bigger team on the same
 * projects: two workers in a project, people with different roles in different
 * projects, and people outside a project. These are its members.
 */
const TEAM: Record<string, { worker: string[]; reviewer: string[] }> = {
  'call-transcripts': { worker: ['sam', 'lin'], reviewer: ['wen'] },
  'street-objects': { worker: ['wen', 'lin'], reviewer: ['sam', 'kai'] },
  'code-correctness': { worker: ['lin', 'mia'], reviewer: ['kai'] },
  'llm-rating': { worker: ['mia'], reviewer: ['kai'] },
};
const TEAM_USERS = { ada: 'Ada Park', sam: 'Sam Rivera', wen: 'Wen Li', lin: 'Lin Chen', kai: 'Kai Novak', mia: 'Mia Torres' };

/** users.yaml for the test team. Everyone has the demo accounts' password. */
function teamUsersYaml(): string {
  const { users } = parse(readFileSync(path.join(REPO_PROJECTS, 'users.yaml'), 'utf8')) as { users: { password: string }[] };
  const people = Object.entries(TEAM_USERS).map(
    ([id, name]) => `  - { id: ${id}, name: ${name}, email: ${id}@example.com, password: "${users[0].password}" }`,
  );
  return ['users:', ...people, ''].join('\n');
}

export interface TestServer {
  ctx: AppContext;
  base: string;
  /** A client signed in as this user, or signed out without one. */
  as: (userId?: string) => Client;
  /** A valid session cookie for this user, for requests made with fetch. */
  cookie: (userId: string) => string;
  close: () => Promise<void>;
}

export type Client = (
  method: string,
  url: string,
  body?: unknown,
) => Promise<{ status: number; body: any; headers: Headers }>;

/**
 * Start the API on a free port with an in-memory database, by default on the
 * repo's projects with the test team. New projects go to `createdDir`, if given.
 */
export async function startServer(projectsDir = teamProjects(), createdDir: string | null = null): Promise<TestServer> {
  const db = openDb(':memory:');
  let clock = Date.UTC(2026, 11, 12, 9, 0, 0);
  const ctx: AppContext = { db, registry: loadRegistry(projectsDir, db, createdDir), now: () => clock++, secret: randomBytes(32) };
  const app = createApp(ctx);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    ctx,
    base,
    as: (userId) => client(base, userId ? sessionCookie(ctx, userId) : undefined),
    cookie: (userId) => sessionCookie(ctx, userId),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        db.close();
      }),
  };
}

/** Tests sign in by making the cookie the server would set; tests/session.test.ts covers signing in with a password. */
export function sessionCookie(ctx: AppContext, userId: string): string {
  return `${SESSION_COOKIE}=${makeSessionToken(ctx, userId, SHORT_SESSION_MS)}`;
}

export function client(base: string, cookie?: string): Client {
  return async (method, url, body) => {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(base + url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed, headers: res.headers };
  };
}

/**
 * Build a projects/ folder in a temp dir: the test team's users.yaml plus the
 * given files, keyed by path relative to projects/ (e.g. 'demo/project.yaml').
 */
export function makeProjects(files: Record<string, string | Buffer>): string {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'apb-fixture-')), 'projects');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'users.yaml'), teamUsersYaml());
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return dir;
}

/** Copy the repo's projects/ folder to a temp dir, with the test team, so a test can break files freely. */
export function copyProjects(): string {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'apb-projects-')), 'projects');
  cpSync(REPO_PROJECTS, dir, { recursive: true });
  writeFileSync(path.join(dir, 'users.yaml'), teamUsersYaml());
  for (const [id, { worker, reviewer }] of Object.entries(TEAM)) {
    const file = path.join(dir, id, 'project.yaml');
    const members = /^members:\n(?: {2}.*\n)+/m;
    const text = readFileSync(file, 'utf8');
    if (!members.test(text)) throw new Error(`no members in ${file}`);
    writeFileSync(file, text.replace(members, `members:\n  admin: [ada]\n  worker: [${worker.join(', ')}]\n  reviewer: [${reviewer.join(', ')}]\n`));
  }
  return dir;
}

let teamDir: string | undefined;
/** The repo's projects with the test team, copied once per test file. Most tests run on it. */
export const teamProjects = (): string => (teamDir ??= copyProjects());

/** Replace text in a file; fails loudly if the text is not there. */
export function editFile(file: string, from: string, to: string): void {
  const text = readFileSync(file, 'utf8');
  if (!text.includes(from)) throw new Error(`"${from}" not found in ${file}`);
  writeFileSync(file, text.replace(from, to));
}

/** 1-based line and column of the first occurrence of `needle` in a file. */
export function positionOf(file: string, needle: string, occurrence = 1): { line: number; col: number } {
  const text = readFileSync(file, 'utf8');
  let index = -1;
  for (let i = 0; i < occurrence; i++) {
    index = text.indexOf(needle, index + 1);
    if (index === -1) throw new Error(`"${needle}" not found in ${file}`);
  }
  const before = text.slice(0, index).split('\n');
  return { line: before.length, col: before[before.length - 1].length + 1 };
}
