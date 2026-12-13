import { IconCode, IconFileText, IconListCheck, IconPencil, IconPhoto, IconUserShield, IconWaveSine, type Icon } from '@tabler/icons-react';
import type { Modality, Role, TaskStatus } from '../../shared/api';

export function roleLabel(role: Role): string {
  return { admin: 'Admin', worker: 'Worker', reviewer: 'Reviewer' }[role];
}

export function roleIcon(role: Role): Icon {
  return { admin: IconUserShield, worker: IconPencil, reviewer: IconListCheck }[role];
}

/** Where each role lands inside a project. */
export function rolePath(projectId: string, role: Role): string {
  return `/p/${projectId}/${{ admin: 'admin', worker: 'work', reviewer: 'review' }[role]}`;
}

export function modalityLabel(modality: Modality): string {
  return { image: 'Image', audio: 'Audio', code: 'Code', text: 'Text' }[modality];
}

export function modalityIcon(modality: Modality): Icon {
  return { image: IconPhoto, audio: IconWaveSine, code: IconCode, text: IconFileText }[modality];
}

export function statusLabel(status: TaskStatus): string {
  return { unassigned: 'Unassigned', assigned: 'To do', submitted: 'In review', returned: 'Returned', passed: 'Passed' }[status];
}

/** One color per status, used as a small dot or a bar segment, never as a large fill. */
export function statusColor(status: TaskStatus): string {
  return { unassigned: '#a1a1a1', assigned: '#0070f3', submitted: '#f5a623', returned: '#e5484d', passed: '#18a058' }[status];
}

export function formatTime(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** "just now", "5 min ago", "3 h ago", or the date for anything older than a day. */
export function relativeTime(ms: number, now = Date.now()): string {
  const minutes = Math.round((now - ms) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatTime(ms);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
