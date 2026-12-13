import { readdirSync } from 'node:fs';
import path from 'node:path';
import type { FileIssue, LoadFailure, Membership, User } from '../../shared/api';
import type { Db } from '../db';
import { loadProject, type LoadedProject } from './loader';
import { loadUsers } from './users';

/** Everything loaded from projects/ at startup. Definitions are only read at startup. */
export interface Registry {
  projectsDir: string;
  users: User[];
  usersById: Map<string, User>;
  projects: Map<string, LoadedProject>;
  /** Projects that were skipped, with the reasons. The others keep working. */
  failures: LoadFailure[];
}

/** Paths in messages read like `projects/<id>/project.yaml`, wherever the folder is. */
export function displayPath(projectsDir: string, ...parts: string[]): string {
  return [path.basename(projectsDir), ...parts].join('/');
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
export function loadRegistry(projectsDir: string, db?: Db): Registry {
  const users = loadUsers(path.join(projectsDir, 'users.yaml'), displayPath(projectsDir, 'users.yaml'));
  const userIds = new Set(users.map((u) => u.id));
  const projects = new Map<string, LoadedProject>();
  const failures: LoadFailure[] = [];

  for (const id of listProjectFolders(projectsDir)) {
    const { project, issues } = loadProject(path.join(projectsDir, id), displayPath(projectsDir, id, 'project.yaml'), userIds);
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

  return { projectsDir, users, usersById: new Map(users.map((u) => [u.id, u])), projects, failures };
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
