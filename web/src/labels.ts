import type { Modality, Role, TaskStatus } from '../../shared/api';

export function roleLabel(role: Role): string {
  return { admin: 'Admin', worker: 'Worker', reviewer: 'Reviewer' }[role];
}

export function roleColor(role: Role): string {
  return { admin: 'grape', worker: 'blue', reviewer: 'teal' }[role];
}

/** Where each role lands inside a project. */
export function rolePath(projectId: string, role: Role): string {
  return `/p/${projectId}/${{ admin: 'admin', worker: 'work', reviewer: 'review' }[role]}`;
}

export function modalityLabel(modality: Modality): string {
  return { image: 'Image', audio: 'Audio', code: 'Code', text: 'Text' }[modality];
}

export function modalityColor(modality: Modality): string {
  return { image: 'orange', audio: 'cyan', code: 'violet', text: 'gray' }[modality];
}

export function statusLabel(status: TaskStatus): string {
  return { unassigned: 'Unassigned', assigned: 'To do', submitted: 'Waiting for review', returned: 'Returned', passed: 'Passed' }[status];
}

export function statusColor(status: TaskStatus): string {
  return { unassigned: 'gray', assigned: 'blue', submitted: 'yellow', returned: 'red', passed: 'green' }[status];
}

export function formatTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
