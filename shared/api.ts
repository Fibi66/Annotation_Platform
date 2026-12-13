// Request and response types shared by the server and the pages.
import type { Annotation } from './annotation/schema';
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
  email: string;
}

export interface Membership {
  projectId: string;
  projectName: string;
  role: Role;
}

export interface SessionResponse {
  user: User | null;
  /** Projects that were not loaded. Only sent to people who are an admin somewhere. */
  failures: LoadFailure[];
}

export interface SignInRequest {
  email: string;
  password: string;
  /** Keep the session for 30 days instead of until the browser closes. */
  remember?: boolean;
}

/** Someone in a project, with their role there. */
export interface Member {
  id: string;
  name: string;
  role: Role;
}

/** What a project is about, for labels: image, audio, code (text with a language) or text. */
export type Modality = ObjectType | 'code';

export function modalityOf(def: ProjectDefinition): Modality {
  const types = new Set(def.objects.map((o) => o.type));
  if (types.has('image')) return 'image';
  if (types.has('audio')) return 'audio';
  return def.objects.some((o) => o.language) ? 'code' : 'text';
}

/** What is waiting for me in a project, by my role there. */
export type PortalTodo =
  /** `next`: the task to open next, returned ones first. */
  | { role: 'worker'; toDo: number; returned: number; inReview: number; passed: number; next: number | null }
  /** `reviewed`: my review decisions in this project. `next`: the oldest task waiting. */
  | { role: 'reviewer'; waiting: number; reviewed: number; next: number | null }
  | {
      role: 'admin';
      passed: number;
      total: number;
      inReview: number;
      returned: number;
      unassigned: number;
      /** Items in the data file and not imported yet. */
      notImported: number;
      imported: number;
      /** Imported items that have no task yet. */
      withoutTask: number;
    };

export interface PortalProject {
  id: string;
  name: string;
  description?: string;
  role: Role;
  modality: Modality;
  todo: PortalTodo;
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
  /** Everyone in the project: admins, then workers, then reviewers. */
  members: Member[];
}

// ---- New projects ----

/** A starting point for a new project: a copy of a project I run, or the blank one. */
export interface ProjectTemplate {
  /** The project whose definition, data file and media are copied, or null for the blank one. */
  from: string | null;
  name: string;
  modality: Modality;
  /** project.yaml to start from: renamed, with me as its admin. */
  yaml: string;
  /** Items in the data file that would be copied; 0 for the blank one. */
  items: number;
  /** Sample data (JSON Lines) for the blank one; null when files are copied. */
  data: string | null;
}

export interface TemplatesResponse {
  templates: ProjectTemplate[];
}

export interface DraftCheckRequest {
  yaml: string;
  /** The template whose first item the preview shows. */
  from: string | null;
  /** Data text whose first item the preview shows, when there is no template to copy. */
  data?: string | null;
}

export interface DraftCheckResponse {
  /** Every problem in the definition, by line; empty when it can be created. */
  issues: FileIssue[];
  definition: ProjectDefinition | null;
  /** An item to show in the preview, with its media, when there is one. */
  sample: { item: { id: string; data: Record<string, unknown> }; media: Record<string, MediaRef> } | null;
}

export interface CreateProjectRequest {
  /** Folder name and the part of the address: lowercase letters, digits and "-". */
  id: string;
  yaml: string;
  /** Copy this project's data file and media into the new one. */
  from: string | null;
  /** Or write this text as the data file. */
  data: string | null;
}

export interface CreateProjectResponse {
  id: string;
}

// ---- Admin ----

/** An item in the data file that cannot be imported, and why. `index` is its 1-based position. */
export interface ItemProblem {
  index: number;
  id?: string;
  reason: string;
}

export interface ImportResult {
  imported: number;
  alreadyImported: number;
  problems: ItemProblem[];
}

export interface CreateTasksResult {
  created: number;
}

export interface AssignRequest {
  taskIds: number[];
  workerId: string;
}

export interface AssignResult {
  assigned: number[];
  skipped: { taskId: number; reason: string }[];
}

export interface WorkerStats {
  id: string;
  name: string;
  /** Tasks currently with this worker, in any status. */
  assigned: number;
  waiting: number;
  returned: number;
  passed: number;
  /** Review decisions on this worker's submissions. */
  reviews: number;
  passRate: number | null;
}

export interface Overview {
  total: number;
  counts: Record<TaskStatus, number>;
  /** passed / total, or null when there are no tasks. */
  progress: number | null;
  reviews: number;
  /** pass decisions / all decisions, or null before the first review. */
  passRate: number | null;
  workers: WorkerStats[];
  data: {
    file: string;
    inFile: number;
    imported: number;
    notImported: number;
    problems: number;
    withoutTask: number;
    fileError?: string;
  };
}

export interface TaskRow {
  id: number;
  itemId: string;
  status: TaskStatus;
  workerId: string | null;
  workerName: string | null;
  /** How many times it has been submitted. */
  round: number;
  updatedAt: number;
  mediaMissing: boolean;
}

export interface TaskListResponse {
  tasks: TaskRow[];
  workers: Pick<User, 'id' | 'name'>[];
}

// ---- Tasks, work and review ----

export interface TaskSummary {
  id: number;
  itemId: string;
  status: TaskStatus;
  /** How many times it has been submitted. The next submission is round + 1. */
  round: number;
  updatedAt: number;
  workerId: string | null;
  workerName: string | null;
}

export interface WorkListResponse {
  todo: TaskSummary[];
  returned: TaskSummary[];
  /** Waiting for review or passed. */
  submitted: TaskSummary[];
}

export type Decision = 'pass' | 'fail';

export interface ReviewRecord {
  decision: Decision;
  comment: string;
  /** Checklist items the reviewer did not tick, as written in the checklist. */
  failedChecks: string[];
  reviewerId: string;
  reviewerName: string;
  createdAt: number;
}

export interface RoundRecord {
  round: number;
  workerId: string;
  workerName: string;
  result: Annotation;
  submittedAt: number;
  review: ReviewRecord | null;
}

export interface MediaRef {
  url: string;
  /** The file was imported but is gone now. The task cannot be submitted. */
  missing: boolean;
}

export interface TaskDetail {
  task: TaskSummary;
  item: { id: string; data: Record<string, unknown> };
  /** Media for image and audio objects, keyed by object name. */
  media: Record<string, MediaRef>;
  rounds: RoundRecord[];
  /** Everything that happened to the task. Admins only. */
  events?: TaskEvent[];
}

export interface SubmitRequest {
  /** The task's round when the page was opened; a different round means the page is stale. */
  seenRound: number;
  result: Annotation;
}

export interface SubmitResponse {
  round: number;
  /** My next task to do (returned ones first), if any. */
  next: number | null;
}

export interface ReviewRequest {
  /** The round on the page. A review of an older round is refused. */
  round: number;
  decision: Decision;
  /** Indexes of the checklist items the reviewer ticked. Pass needs all of them. */
  checked: number[];
  /** Required to return a task: what the worker should fix. */
  comment?: string;
}

export interface ReviewResponse {
  decision: Decision;
  /** The oldest task still waiting for review, if any. */
  next: number | null;
}

export interface ReviewedRow {
  taskId: number;
  itemId: string;
  round: number;
  decision: Decision;
  reviewedAt: number;
  /** Where the task is now. */
  status: TaskStatus;
  workerName: string | null;
}

export interface ReviewListResponse {
  /** Oldest first. */
  waiting: TaskSummary[];
  /** My latest reviews in this project, newest first. */
  reviewed: ReviewedRow[];
}

export interface TaskEvent {
  type: string;
  actorId: string;
  actorName: string;
  from: TaskStatus | null;
  to: TaskStatus | null;
  at: number;
  detail: unknown;
}

/** The admin's Definition tab: the file as written and the output format it makes. */
export interface DefinitionResponse {
  /** Like projects/<id>/project.yaml. */
  file: string;
  yaml: string;
  version: string;
  /** The output format as JSON Schema. */
  jsonSchema: Record<string, unknown>;
  /** Rules the server checks that the JSON Schema cannot express. */
  rules: string[];
}
