// `npm run check`: check users.yaml, every project definition and every data
// file with the same code the server uses: the projects in projects/ and the ones
// made in the app (storage/projects/). Writes nothing. Exits 1 on any problem.
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatFileIssue } from '../shared/api';
import { readDataFile } from './projects/items';
import { loadProject } from './projects/loader';
import { createdLabel, displayPath, freezeCheck, listProjectFolders } from './projects/registry';
import { loadUsers, UsersFileError } from './projects/users';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectsDir = path.join(root, 'projects');
const createdDir = process.env.NEW_PROJECTS_DIR ? path.resolve(process.env.NEW_PROJECTS_DIR) : path.join(root, 'storage', 'projects');
const sources = [{ dir: projectsDir, label: path.basename(projectsDir) }];
if (existsSync(createdDir)) sources.push({ dir: createdDir, label: createdLabel(createdDir) });

let userIds: Set<string>;
try {
  const users = loadUsers(path.join(projectsDir, 'users.yaml'), displayPath(projectsDir, 'users.yaml'));
  userIds = new Set(users.map((u) => u.id));
  console.log(`users.yaml        OK (${users.length} users)`);
} catch (err) {
  if (!(err instanceof UsersFileError)) throw err;
  console.log('users.yaml has problems (nothing else was checked):');
  for (const issue of err.issues) console.log(`  ${formatFileIssue(issue)}`);
  process.exit(1);
}

// The freeze check needs the tasks; open the database read-only if there is one.
const dbFile = path.join(root, 'storage', 'app.db');
let db: DatabaseSync | undefined;
try {
  if (existsSync(dbFile)) db = new DatabaseSync(dbFile, { readOnly: true });
} catch {
  db = undefined;
}

let problems = 0;
const seen = new Set<string>();
for (const { dir, label } of sources) for (const id of listProjectFolders(dir)) checkProject(dir, label, id);
db?.close();

function checkProject(dir: string, label: string, id: string) {
  if (seen.has(id)) {
    problems += 1;
    console.log(`${id.padEnd(17)} 1 problem`);
    console.log(`  ${label}/${id}/project.yaml: another project already has the id "${id}"`);
    return;
  }
  seen.add(id);
  const { project, issues } = loadProject(path.join(dir, id), `${label}/${id}/project.yaml`, userIds);
  if (!project) {
    problems += issues.length;
    console.log(`${id.padEnd(17)} ${issues.length} problem${issues.length === 1 ? '' : 's'}`);
    for (const issue of issues) console.log(`  ${formatFileIssue(issue)}`);
    return;
  }
  const frozen = db ? safeFreezeCheck(db, project) : null;
  if (frozen) {
    problems += 1;
    console.log(`${id.padEnd(17)} 1 problem`);
    console.log(`  ${formatFileIssue(frozen)}`);
    return;
  }

  // Dry run of the import checks: nothing is written.
  const data = readDataFile(project);
  const dataFile = `${label}/${id}/${project.definition.data.file}`;
  if (data.fileError) {
    problems += 1;
    console.log(`${id.padEnd(17)} 1 problem`);
    console.log(`  ${dataFile}: ${data.fileError}`);
    return;
  }
  if (data.problems.length) {
    problems += data.problems.length;
    console.log(`${id.padEnd(17)} ${data.problems.length} item${data.problems.length === 1 ? '' : 's'} cannot be imported`);
    for (const p of data.problems) console.log(`  ${dataFile} item ${p.index}${p.id ? ` (id "${p.id}")` : ''}: ${p.reason}`);
    return;
  }
  console.log(`${id.padEnd(17)} OK (${data.entries.length} items, definition version ${project.version})`);
}

function safeFreezeCheck(database: DatabaseSync, project: Parameters<typeof freezeCheck>[1]) {
  try {
    return freezeCheck(database, project);
  } catch {
    return null; // an old or empty database has nothing to compare against
  }
}

if (problems) {
  console.log(`\n${problems} problem${problems === 1 ? '' : 's'} found. Fix them and run npm run check again.`);
  process.exit(1);
}
console.log('\nEverything looks good.');
