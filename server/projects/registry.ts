import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { FileIssue, LoadFailure, Membership, User } from '../../shared/api';
import type { Db } from '../db';
import { loadProject, type LoadedProject } from './loader';
import { loadUsers } from './users';

/**
 * Everything loaded from projects/ (and storage/projects/, where projects made
 * in the app are saved) at startup. After that, only a new project is added.
 */
export interface Registry {
  projectsDir: string;
  /** Where projects made in the app go; null when the app cannot make projects (tests that do not need it). */
  createdDir: string | null;
  /** Safe to send to the pages: no password hashes. */
  users: User[];
  usersById: Map<string, User>;
  /** Lowercased email to user id. */
  idsByEmail: Map<string, string>;
  /** User id to password hash. Users without one cannot sign in. */
  passwordHashes: Map<string, string>;
  projects: Map<string, LoadedProject>;
  /** Projects that were skipped, with the reasons. The others keep working. */
  failures: LoadFailure[];
}

/** Paths in messages read like `projects/<id>/project.yaml`, wherever the folder is. */
export function displayPath(projectsDir: string, ...parts: string[]): string {
  return [path.basename(projectsDir), ...parts].join('/');
}

/** `storage/projects`: the folder and its parent, for messages. */
export function createdLabel(createdDir: string): string {
  return `${path.basename(path.dirname(createdDir))}/${path.basename(createdDir)}`;
}

/** Every folder in projects/ is a project; the folder name is its id. */
export function listProjectFolders(projectsDir: string): string[] {
  return readdirSync(projectsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Load users.yaml (any problem there throws: nothing can work without it),
 * then every project. A project with problems is skipped and reported.
 */
export function loadRegistry(projectsDir: string, db?: Db, createdDir: string | null = null): Registry {
  const accounts = loadUsers(path.join(projectsDir, 'users.yaml'), displayPath(projectsDir, 'users.yaml'));
  const users: User[] = accounts.map(({ id, name, email }) => ({ id, name, email }));
  const userIds = new Set(users.map((u) => u.id));
  const projects = new Map<string, LoadedProject>();
  const failures: LoadFailure[] = [];

  const sources = [{ dir: projectsDir, label: path.basename(projectsDir) }];
  if (createdDir && existsSync(createdDir)) sources.push({ dir: createdDir, label: createdLabel(createdDir) });

  for (const source of sources) {
    for (const id of listProjectFolders(source.dir)) {
      const file = `${source.label}/${id}/project.yaml`;
      if (projects.has(id) || failures.some((f) => f.projectId === id)) {
        failures.push({ projectId: id, issues: [{ file, line: 1, col: 1, path: '', message: `another project already has the id "${id}"` }] });
        continue;
      }
      const { project, issues } = loadProject(path.join(source.dir, id), file, userIds);
      if (!project) {
        failures.push({ projectId: id, issues });
        continue;
      }
      const frozen = db ? freezeCheck(db, project) : null;
      if (frozen) {
        failures.push({ projectId: id, issues: [frozen] });
        continue;
      }
      projects.set(id, project);
    }
  }

  return {
    projectsDir,
    createdDir,
    users,
    usersById: new Map(users.map((u) => [u.id, u])),
    idsByEmail: new Map(users.map((u) => [u.email.toLowerCase(), u.id])),
    passwordHashes: new Map(accounts.flatMap((a) => (a.password ? [[a.id, a.password] as const] : []))),
    projects,
    failures,
  };
}

/**
 * Objects, controls and the checklist are frozen once a project has tasks, so
 * every task is annotated and reviewed under the rules it started with.
 * Returns the problem if the file changed since, or null.
 */
export function freezeCheck(db: Db, project: LoadedProject): FileIssue | null {
  const rows = db.prepare('SELECT DISTINCT definition_version AS v FROM tasks WHERE project_id = ?').all(project.id) as { v: string }[];
  const stale = rows.map((r) => r.v).filter((v) => v !== project.version);
  if (!stale.length) return null;
  return {
    file: project.file,
    line: 1,
    col: 1,
    path: '',
    message:
      `objects, controls or the review checklist changed after tasks were created ` +
      `(tasks use version ${stale.join(', ')}, the file is now ${project.version}). ` +
      'Change them back, or copy the project to a new folder to start it under a new project id. ' +
      'On a test setup, npm run reset deletes all tasks of all projects instead.',
  };
}

export function membershipsOf(registry: Registry, userId: string): Membership[] {
  const out: Membership[] = [];
  for (const project of registry.projects.values()) {
    const role = project.roles.get(userId);
    if (role) out.push({ projectId: project.id, projectName: project.definition.name, role });
  }
  return out;
}
