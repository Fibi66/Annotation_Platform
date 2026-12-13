// Starts everything in one Node process on one port: the API, the media files,
// and the pages (Vite runs as Express middleware, so there is no build step).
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
  registry = loadRegistry(path.join(root, 'projects'), db);
} catch (err) {
  if (err instanceof UsersFileError) {
    fail('projects/users.yaml has problems, so nothing was started:', ...err.issues.map((i) => `  ${formatFileIssue(i)}`));
  }
  throw err;
}

const app = createApp({ db, registry, now: Date.now });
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
  console.log('  Annotation Platform Builder');
  console.log(`  Open http://localhost:${port}`);
  console.log(`  Users: ${registry.users.map((u) => u.id).join(', ')}`);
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
