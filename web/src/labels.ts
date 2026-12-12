import type { Role } from '../../shared/api';

export function roleLabel(role: Role): string {
  return { admin: 'Admin', worker: 'Worker', reviewer: 'Reviewer' }[role];
}

export function roleColor(role: Role): string {
  return { admin: 'grape', worker: 'blue', reviewer: 'teal' }[role];
}
