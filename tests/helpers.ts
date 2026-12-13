import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app';
import { makeSessionToken, SESSION_COOKIE, SHORT_SESSION_MS } from '../server/auth';
import type { AppContext } from '../server/context';
import { openDb } from '../server/db';
import { loadRegistry } from '../server/projects/registry';

export const REPO_PROJECTS = path.resolve(import.meta.dirname, '..', 'projects');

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

/** Start the API on a free port with an in-memory database. New projects go to `createdDir`, if given. */
export async function startServer(projectsDir = REPO_PROJECTS, createdDir: string | null = null): Promise<TestServer> {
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
 * Build a projects/ folder in a temp dir: the repo's users.yaml plus the given
 * files, keyed by path relative to projects/ (e.g. 'demo/project.yaml').
 */
export function makeProjects(files: Record<string, string | Buffer>): string {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), 'apb-fixture-')), 'projects');
  mkdirSync(dir, { recursive: true });
  cpSync(path.join(REPO_PROJECTS, 'users.yaml'), path.join(dir, 'users.yaml'));
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return dir;
}

/** Copy the repo's projects/ folder to a temp dir so a test can break files freely. */
export function copyProjects(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'apb-projects-'));
  cpSync(REPO_PROJECTS, path.join(dir, 'projects'), { recursive: true });
  return path.join(dir, 'projects');
}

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
