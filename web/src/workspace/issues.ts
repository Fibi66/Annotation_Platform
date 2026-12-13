import type { Issue, PathSegment } from '../../../shared/api';

/** Issues whose path starts with `prefix`. */
export function issuesUnder(issues: Issue[], prefix: PathSegment[]): Issue[] {
  return issues.filter((issue) => prefix.every((segment, i) => issue.path[i] === segment));
}

/** Messages for exactly this path, joined for a form field's error slot. */
export function errorAt(issues: Issue[], path: PathSegment[]): string | undefined {
  const messages = issues
    .filter((issue) => issue.path.length === path.length && path.every((segment, i) => issue.path[i] === segment))
    .map((issue) => issue.message);
  return messages.length ? [...new Set(messages)].join('; ') : undefined;
}

export function formatPath(path: PathSegment[]): string {
  return path.reduce<string>((out, segment) => (typeof segment === 'number' ? `${out}[${segment}]` : out ? `${out}.${segment}` : segment), '');
}
