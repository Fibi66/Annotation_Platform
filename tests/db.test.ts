import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrate, openDb, SCHEMA_VERSION, SchemaVersionError, transaction } from '../server/db';

function tables(db: ReturnType<typeof openDb>): string[] {
  return (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all() as { name: string }[]).map(
    (r) => r.name,
  );
}

describe('database', () => {
  it('creates the five tables and records the schema version', () => {
    const db = openDb(':memory:');
    expect(tables(db)).toEqual(['annotations', 'events', 'items', 'reviews', 'tasks']);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(SCHEMA_VERSION);
  });

  it('can create the tables again without errors or data loss', () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'apb-db-')), 'app.db');
    const first = openDb(file);
    first.prepare(`INSERT INTO items (project_id, id, data, imported_at) VALUES ('p', '1', '{}', 0)`).run();
    first.close();
    const second = openDb(file);
    migrate(second);
    expect(second.prepare('SELECT count(*) AS n FROM items').get()).toEqual({ n: 1 });
    second.close();
  });

  it('asks for npm run reset when the schema version does not match', () => {
    const db = openDb(':memory:');
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    expect(() => migrate(db)).toThrow(SchemaVersionError);
    expect(() => migrate(db)).toThrow(/npm run reset/);
  });

  it('rolls back the whole transaction when something throws', () => {
    const db = openDb(':memory:');
    expect(() =>
      transaction(db, () => {
        db.prepare(`INSERT INTO items (project_id, id, data, imported_at) VALUES ('p', '1', '{}', 0)`).run();
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.prepare('SELECT count(*) AS n FROM items').get()).toEqual({ n: 0 });
  });

  it('only accepts the five task statuses', () => {
    const db = openDb(':memory:');
    db.prepare(`INSERT INTO items (project_id, id, data, imported_at) VALUES ('p', '1', '{}', 0)`).run();
    expect(() =>
      db
        .prepare(
          `INSERT INTO tasks (project_id, item_id, status, definition_version, created_at, updated_at) VALUES ('p', '1', 'done', 'v', 0, 0)`,
        )
        .run(),
    ).toThrow(/CHECK/);
  });
});
