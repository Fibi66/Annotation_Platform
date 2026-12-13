import {
  IconArrowBackUp,
  IconChartBar,
  IconChecks,
  IconCircleDashed,
  IconFileCode,
  IconInbox,
  IconListNumbers,
  IconSend,
  IconTable,
  type Icon,
} from '@tabler/icons-react';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import type { PortalProject, Role } from '../../shared/api';
import { rolePath } from './labels';

// The lists and pages inside a project, one set per role. Each is a link in the
// sidebar (`?view=`), because they sit side by side rather than one after another.

export const WORK_VIEWS = ['returned', 'todo', 'submitted'] as const;
export type WorkView = (typeof WORK_VIEWS)[number];
export const REVIEW_VIEWS = ['waiting', 'reviewed'] as const;
export type ReviewView = (typeof REVIEW_VIEWS)[number];
export const ADMIN_VIEWS = ['setup', 'progress', 'tasks', 'definition'] as const;
export type AdminView = (typeof ADMIN_VIEWS)[number];

const VIEW_LABELS: Record<string, string> = {
  returned: 'Returned',
  todo: 'To do',
  submitted: 'Submitted',
  waiting: 'To review',
  reviewed: 'Reviewed',
  setup: 'Setup',
  progress: 'Progress',
  tasks: 'Tasks',
  definition: 'Definition',
};

export function viewLabel(view: string): string | undefined {
  return VIEW_LABELS[view];
}

export function pickView<T extends string>(views: readonly T[], value: string | null): T | null {
  return views.includes(value as T) ? (value as T) : null;
}

/**
 * The view in the address, or `fallback` once it is known, written back into
 * the address so the sidebar can show where I am.
 */
export function useView<T extends string>(views: readonly T[], fallback: T | null): T | null {
  const [params, setParams] = useSearchParams();
  const picked = pickView(views, params.get('view'));
  const view = picked ?? fallback;
  useEffect(() => {
    if (picked || !view) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('view', view);
        return next;
      },
      { replace: true },
    );
  }, [picked, view, setParams]);
  return view;
}

export function viewPath(projectId: string, role: Role, view: string): string {
  return `${rolePath(projectId, role)}?view=${view}`;
}

/** Where a worker starts: what came back first, then what is new, then what is done. */
export function defaultWorkView(c: { returned: number; toDo: number; submitted: number }): WorkView {
  if (c.returned) return 'returned';
  if (c.toDo || !c.submitted) return 'todo';
  return 'submitted';
}

export interface SetupCounts {
  imported: number;
  notImported: number;
  withoutTask: number;
  total: number;
  unassigned: number;
}

/** The admin's two setup steps: every item imported with a task, then every task with a worker. */
export function setupState(c: SetupCounts) {
  const data = c.imported > 0 && c.notImported === 0 && c.withoutTask === 0;
  const assign = c.total > 0 && c.unassigned === 0;
  return { data, assign, complete: data && assign, step: !data ? 0 : !assign ? 1 : 2 };
}

export interface ViewLink {
  view: string;
  label: string;
  icon: Icon;
  count?: number;
  /** Shown in red: work that came back. */
  attention?: boolean;
  /** A step that is finished, shown with a tick. */
  done?: boolean;
}

/** The sidebar links under a project, for my role in it. */
export function projectViews(project: PortalProject): ViewLink[] {
  const todo = project.todo;
  if (todo.role === 'worker') {
    return [
      { view: 'returned', label: VIEW_LABELS.returned, icon: IconArrowBackUp, count: todo.returned, attention: todo.returned > 0 },
      { view: 'todo', label: 'To do', icon: IconCircleDashed, count: todo.toDo },
      { view: 'submitted', label: 'Submitted', icon: IconSend, count: todo.inReview + todo.passed },
    ];
  }
  if (todo.role === 'reviewer') {
    return [
      { view: 'waiting', label: 'To review', icon: IconInbox, count: todo.waiting },
      { view: 'reviewed', label: 'Reviewed', icon: IconChecks, count: todo.reviewed },
    ];
  }
  return [
    { view: 'setup', label: 'Setup', icon: IconListNumbers, done: setupState(todo).complete },
    { view: 'progress', label: 'Progress', icon: IconChartBar },
    { view: 'tasks', label: 'Tasks', icon: IconTable },
    { view: 'definition', label: 'Definition', icon: IconFileCode },
  ];
}
