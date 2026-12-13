import type { Db } from './db';
import type { Registry } from './projects/registry';

/** What every route and service needs. Tests build one with an in-memory database. */
export interface AppContext {
  db: Db;
  registry: Registry;
  now: () => number;
  /** Signs session cookies. At least 32 random bytes. */
  secret: Buffer;
}
