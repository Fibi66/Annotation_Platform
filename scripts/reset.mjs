// `npm run reset`: delete the local database so the next `npm start` begins empty.
// Stop the server first.
import { rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = path.join(root, 'storage', 'app.db');
const existed = existsSync(db);
for (const suffix of ['', '-wal', '-shm']) rmSync(db + suffix, { force: true });
console.log(
  existed
    ? 'Deleted storage/app.db. The next npm start begins with an empty database.'
    : 'There was no database to delete (storage/app.db does not exist).',
);
