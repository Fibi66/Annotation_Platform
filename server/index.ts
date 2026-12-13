// Starts everything in one Node process on one port: the API, the media files,
// and the pages (Vite runs as Express middleware, so there is no build step).
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { formatFileIssue } from '../shared/api';
import { createApp } from './app';
import { openDb, SchemaVersionError, type Db } from './db';
import { loadRegistry, type Registry } from './projects/registry';
import { UsersFileError } from './projects/users';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function fail(...lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 22)) {
  fail(`Node 22.22 or newer is required (24 recommended). This is Node ${process.versions.node}.`);
}

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port <= 0 || port > 65535) fail(`PORT must be a number from 1 to 65535, got "${process.env.PORT}"`);

// DB_FILE lets scripts (npm run screenshots) use a throwaway database.
const dbFile = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(root, 'storage', 'app.db');
let db: Db;
try {
  db = openDb(dbFile);
} catch (err) {
  if (err instanceof SchemaVersionError) fail(err.message);
  throw err;
}

let registry: Registry;
try {
  // Projects made in the app. NEW_PROJECTS_DIR lets scripts keep them out of storage/.
  const createdDir = process.env.NEW_PROJECTS_DIR ? path.resolve(process.env.NEW_PROJECTS_DIR) : path.join(root, 'storage', 'projects');
  registry = loadRegistry(path.join(root, 'projects'), db, createdDir);
} catch (err) {
  if (err instanceof UsersFileError) {
    fail('projects/users.yaml has problems, so nothing was started:', ...err.issues.map((i) => `  ${formatFileIssue(i)}`));
  }
  throw err;
}

/**
 * The key that signs session cookies: SESSION_SECRET if set, otherwise
 * storage/session-secret, made on the first start. Deleting the file signs
 * everyone out.
 */
function sessionSecret(): Buffer {
  if (process.env.SESSION_SECRET) {
    if (process.env.SESSION_SECRET.length < 32) fail('SESSION_SECRET must be at least 32 characters.');
    return Buffer.from(process.env.SESSION_SECRET);
  }
  const file = path.join(root, 'storage', 'session-secret');
  if (!existsSync(file)) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString('base64url'), { mode: 0o600 });
  }
  chmodSync(file, 0o600);
  return Buffer.from(readFileSync(file, 'utf8').trim());
}

const app = createApp({ db, registry, now: Date.now, secret: sessionSecret() });
const httpServer = createHttpServer(app);
const vite = await createViteServer({
  root,
  configFile: path.join(root, 'vite.config.ts'),
  appType: 'spa',
  logLevel: 'warn',
  server: { middlewareMode: true, ws: { server: httpServer } },
});
app.use(vite.middlewares);

httpServer.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') fail(`Port ${port} is in use. Try PORT=${port + 1} npm start`);
  throw err;
});

httpServer.listen(port, () => {
  console.log('');
  console.log('  Markframe: config-driven annotation workspaces');
  console.log(`  Open http://localhost:${port}`);
  const noPassword = registry.users.filter((u) => !registry.passwordHashes.has(u.id));
  console.log(`  ${registry.users.length} users in projects/users.yaml`);
  if (noPassword.length) console.log(`  No password yet (npm run set-password): ${noPassword.map((u) => u.email).join(', ')}`);
  for (const failure of registry.failures) {
    console.log(`  Skipped project "${failure.projectId}" (fix it and restart):`);
    for (const issue of failure.issues) console.log(`    ${formatFileIssue(issue)}`);
  }
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void vite.close().finally(() => {
      httpServer.close();
      db.close();
      process.exit(0);
    });
  });
}
