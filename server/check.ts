// `npm run check`: check users.yaml, every project definition and every data
// file with the same code the server uses. Writes nothing. Exits 1 on any problem.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatFileIssue } from '../shared/api';
import { loadProject } from './projects/loader';
import { displayPath, listProjectFolders } from './projects/registry';
import { loadUsers, UsersFileError } from './projects/users';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectsDir = path.join(root, 'projects');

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

let problems = 0;
for (const id of listProjectFolders(projectsDir)) {
  const { project, issues } = loadProject(path.join(projectsDir, id), displayPath(projectsDir, id, 'project.yaml'), userIds);
  if (!project) {
    problems += issues.length;
    console.log(`${id.padEnd(17)} ${issues.length} problem${issues.length === 1 ? '' : 's'}`);
    for (const issue of issues) console.log(`  ${formatFileIssue(issue)}`);
    continue;
  }
  console.log(`${id.padEnd(17)} OK (definition version ${project.version})`);
}

if (problems) {
  console.log(`\n${problems} problem${problems === 1 ? '' : 's'} found. Fix them and run npm run check again.`);
  process.exit(1);
}
console.log('\nEverything looks good.');
