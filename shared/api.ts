// Request and response types shared by the server and the pages.
import type { ObjectType } from './controls/types';
import type { ProjectDefinition } from './definition/schema';

export type Role = 'admin' | 'worker' | 'reviewer';
export const ROLES: Role[] = ['admin', 'worker', 'reviewer'];

/** unassigned -> assigned -> submitted -> passed, or submitted -> returned -> submitted. */
export type TaskStatus = 'unassigned' | 'assigned' | 'submitted' | 'returned' | 'passed';
export const TASK_STATUSES: TaskStatus[] = ['unassigned', 'assigned', 'submitted', 'returned', 'passed'];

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

/** What a project is about, for labels: image, audio, code (text with a language) or text. */
export type Modality = ObjectType | 'code';

export function modalityOf(def: ProjectDefinition): Modality {
  const types = new Set(def.objects.map((o) => o.type));
  if (types.has('image')) return 'image';
  if (types.has('audio')) return 'audio';
  return def.objects.some((o) => o.language) ? 'code' : 'text';
}

export interface PortalProject {
  id: string;
  name: string;
  description?: string;
  role: Role;
  modality: Modality;
}

export interface PortalResponse {
  user: User;
  projects: PortalProject[];
}

export interface ProjectInfo {
  id: string;
  definition: ProjectDefinition;
  /** Hash of objects, controls and checklist: the parts frozen once tasks exist. */
  version: string;
}

export interface ProjectResponse {
  project: ProjectInfo;
  role: Role;
}
