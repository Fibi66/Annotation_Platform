// `npm run set-password -- <email or id>`: ask for a new password and store its
// hash in projects/users.yaml. `--all` sets the same password for every user.
// Piped input works too: `echo "new password" | npm run set-password -- ada@example.com`.
// The server reads users.yaml when it starts, so restart it afterwards.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMap, isSeq, parseDocument } from 'yaml';
import { hashPassword } from '../server/auth';
import { loadUsers, UsersFileError } from '../server/projects/users';

const MIN_LENGTH = 8;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'projects', 'users.yaml');

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Read a line from the terminal without showing it. */
function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const done = (error?: Error) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') return done();
        if (char === '\u0003') return done(new Error('Cancelled.'));
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

async function readPiped(): Promise<string> {
  let text = '';
  for await (const chunk of process.stdin) text += String(chunk);
  return text.split(/\r?\n/)[0];
}

const args = process.argv.slice(2);
const all = args.includes('--all');
const who = args.find((a) => !a.startsWith('--'));
if (!all && !who) fail('Usage: npm run set-password -- <email or id>   (or --all for every user)');

let accounts;
try {
  accounts = loadUsers(file, 'projects/users.yaml');
} catch (err) {
  if (err instanceof UsersFileError) fail(`projects/users.yaml has problems:\n${err.issues.map((i) => `  ${i.line}:${i.col} ${i.path}: ${i.message}`).join('\n')}`);
  throw err;
}
const targets = all ? accounts : accounts.filter((a) => a.id === who || a.email.toLowerCase() === who!.toLowerCase());
if (!targets.length) fail(`There is no user "${who}" in projects/users.yaml.`);

let password: string;
if (process.stdin.isTTY) {
  password = await askHidden(`New password for ${all ? 'every user' : targets[0].email}: `);
  if (password !== (await askHidden('Type it again: '))) fail('The two passwords are different. Nothing was changed.');
} else {
  password = await readPiped();
}
if (password.length < MIN_LENGTH) fail(`Use at least ${MIN_LENGTH} characters. Nothing was changed.`);

// Edit the document, not the data, so comments and layout stay as they are.
const doc = parseDocument(readFileSync(file, 'utf8'));
const list = doc.get('users');
if (!isSeq(list)) fail('projects/users.yaml has no users list.');
for (const node of list.items) {
  if (!isMap(node)) continue;
  const id = String(node.get('id'));
  if (targets.some((t) => t.id === id)) node.set('password', await hashPassword(password));
}
writeFileSync(file, doc.toString({ lineWidth: 0 }));
console.log(`Password set for ${targets.map((t) => t.email).join(', ')}. Restart the server to use it.`);
