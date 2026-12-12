// Request and response types shared by the server and the pages.

export type Role = 'admin' | 'worker' | 'reviewer';
export const ROLES: Role[] = ['admin', 'worker', 'reviewer'];

export type PathSegment = string | number;

/** One problem in a submitted annotation or request body. The path points at the bad value. */
export interface Issue {
  path: PathSegment[];
  message: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; issues?: Issue[] };
}

/** A problem in a YAML file, located to line and column (both 1-based). */
export interface FileIssue {
  file: string;
  line: number;
  col: number;
  path: string;
  message: string;
}

export function formatFileIssue(issue: FileIssue): string {
  return `${issue.file}:${issue.line}:${issue.col} ${issue.path ? `${issue.path}: ` : ''}${issue.message}`;
}

/** A project that was skipped at startup, with every reason found. */
export interface LoadFailure {
  projectId: string;
  issues: FileIssue[];
}

export interface User {
  id: string;
  name: string;
}

export interface Membership {
  projectId: string;
  projectName: string;
  role: Role;
}

export interface UserSummary extends User {
  memberships: Membership[];
}

export interface SessionResponse {
  user: User | null;
  users: UserSummary[];
  failures: LoadFailure[];
}
