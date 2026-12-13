import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { FileIssue } from '../../shared/api';
import { definitionErrors } from '../../shared/definition/schema';
import { UsersFileSchema, type Account } from '../../shared/definition/users';
import { YamlFile } from './yaml';

/** users.yaml is shared by every project, so any problem in it stops the program. */
export class UsersFileError extends Error {
  readonly issues: FileIssue[];
  constructor(issues: FileIssue[]) {
    super('projects/users.yaml has problems');
    this.issues = issues;
  }
}

/**
 * Read and check users.yaml. `displayPath` is the path printed in messages.
 * The accounts include password hashes: keep them on the server.
 */
export function loadUsers(file: string, displayPath = path.relative(process.cwd(), file)): Account[] {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    throw new UsersFileError([{ file: displayPath, line: 1, col: 1, path: '', message: 'file not found' }]);
  }
  const yaml = new YamlFile(displayPath, text);
  const syntax = yaml.syntaxIssues();
  if (syntax.length) throw new UsersFileError(syntax);
  const parsed = UsersFileSchema.safeParse(yaml.toJS(), { error: definitionErrors });
  if (!parsed.success) throw new UsersFileError(yaml.zodIssues(parsed.error.issues));
  return parsed.data.users;
}
