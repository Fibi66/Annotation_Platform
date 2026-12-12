import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export type Db = DatabaseSync;

/** Bump when the tables change. A database with another version must be reset. */
export const SCHEMA_VERSION = 1;

export class SchemaVersionError extends Error {}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS items (
  project_id  TEXT    NOT NULL,
  id          TEXT    NOT NULL,
  data        TEXT    NOT NULL,
  imported_at INTEGER NOT NULL,
  PRIMARY KEY (project_id, id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id         TEXT    NOT NULL,
  item_id            TEXT    NOT NULL,
  status             TEXT    NOT NULL
                     CHECK (status IN ('unassigned', 'assigned', 'submitted', 'returned', 'passed')),
  worker_id          TEXT,
  submit_count       INTEGER NOT NULL DEFAULT 0,
  definition_version TEXT    NOT NULL,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL,
  UNIQUE (project_id, item_id),
  FOREIGN KEY (project_id, item_id) REFERENCES items (project_id, id)
);

CREATE TABLE IF NOT EXISTS annotations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id      INTEGER NOT NULL REFERENCES tasks (id),
  round        INTEGER NOT NULL,
  worker_id    TEXT    NOT NULL,
  result       TEXT    NOT NULL,
  submitted_at INTEGER NOT NULL,
  UNIQUE (task_id, round)
);

CREATE TABLE IF NOT EXISTS reviews (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id       INTEGER NOT NULL REFERENCES tasks (id),
  annotation_id INTEGER NOT NULL UNIQUE REFERENCES annotations (id),
  reviewer_id   TEXT    NOT NULL,
  decision      TEXT    NOT NULL CHECK (decision IN ('pass', 'fail')),
  comment       TEXT    NOT NULL DEFAULT '',
  failed_checks TEXT    NOT NULL DEFAULT '[]',
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT    NOT NULL,
  task_id     INTEGER,
  actor_id    TEXT    NOT NULL,
  type        TEXT    NOT NULL,
  from_status TEXT,
  to_status   TEXT,
  detail      TEXT,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS tasks_by_status ON tasks (project_id, status);
CREATE INDEX IF NOT EXISTS tasks_by_worker ON tasks (project_id, worker_id, status);
CREATE INDEX IF NOT EXISTS annotations_by_task ON annotations (task_id);
CREATE INDEX IF NOT EXISTS reviews_by_task ON reviews (task_id);
CREATE INDEX IF NOT EXISTS events_by_time ON events (project_id, created_at);
`;

/** Open (or create) the database. Pass ':memory:' in tests. */
export function openDb(file: string): Db {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 3000');
  migrate(db);
  return db;
}

/** Create the tables. Safe to run again on a database of the same version. */
export function migrate(db: Db): void {
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version !== 0 && version !== SCHEMA_VERSION) {
    throw new SchemaVersionError('The database was created by an older version. Run npm run reset');
  }
  db.exec(SCHEMA);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

/** Run fn in one write transaction; roll back if it throws. */
export function transaction<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // the transaction was already closed
    }
    throw err;
  }
}

export function changes(result: { changes: number | bigint }): number {
  return Number(result.changes);
}
