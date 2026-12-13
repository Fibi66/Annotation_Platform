// Shared by `npm run screenshots` and `npm run e2e`: start the app on a free port
// with a throwaway database, so the data in storage/ is never touched, run the
// script, then stop the app and delete the database whatever happened.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

async function startApp() {
  const port = await freePort();
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'annotation-app-'));
  const server = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'server', 'index.ts')], {
    cwd: root,
    env: { ...process.env, PORT: String(port), DB_FILE: path.join(tmp, 'app.db'), NEW_PROJECTS_DIR: path.join(tmp, 'projects') },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const stop = () => {
    server.kill();
    rmSync(tmp, { recursive: true, force: true });
  };
  const base = `http://localhost:${port}`;
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/session`).then(() => true, () => false)) return { base, stop };
    if (i > 120 || server.exitCode !== null) {
      stop();
      throw new Error('The app did not start.');
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/**
 * Start the app and call `main({ base, chrome })`. `chrome()` launches headless
 * Google Chrome. Exits with the code `main` returns (0 if none), or 1 on an error.
 */
export async function withApp(command, main) {
  let app;
  let browser;
  let code = 1;
  try {
    app = await startApp();
    const chrome = async () => {
      try {
        browser = await chromium.launch({ channel: 'chrome', headless: true });
      } catch {
        throw new Error(`${command} needs Google Chrome. Install it and run again.`);
      }
      return browser;
    };
    code = (await main({ base: app.base, chrome })) ?? 0;
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
  } finally {
    await browser?.close().catch(() => {});
    app?.stop();
  }
  process.exit(code);
}
