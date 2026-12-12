import path from 'node:path';
import type { LoadFailure, User } from '../../shared/api';
import type { Db } from '../db';
import { loadUsers } from './users';

/** Everything loaded from projects/ at startup. Definitions are only read at startup. */
export interface Registry {
  projectsDir: string;
  users: User[];
  usersById: Map<string, User>;
  failures: LoadFailure[];
}

export function loadRegistry(projectsDir: string, _db?: Db): Registry {
  const users = loadUsers(path.join(projectsDir, 'users.yaml'), displayPath(projectsDir, 'users.yaml'));
  return {
    projectsDir,
    users,
    usersById: new Map(users.map((u) => [u.id, u])),
    failures: [],
  };
}

/** Paths in messages read like `projects/<id>/project.yaml`, wherever the folder is. */
export function displayPath(projectsDir: string, ...parts: string[]): string {
  return [path.basename(projectsDir), ...parts].join('/');
}
