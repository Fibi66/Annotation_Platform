// Reading one task with its item, media and every round, for any of the three roles.
import type { Annotation } from '../../shared/annotation/schema';
import type { Decision, MediaRef, Role, RoundRecord, TaskDetail, TaskEvent, TaskStatus, TaskSummary } from '../../shared/api';
import type { AppContext } from '../context';
import { forbidden, notFound } from '../http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fieldOf, mediaPath } from '../projects/items';
import { isInside, type LoadedProject } from '../projects/loader';
import { getItemData, getTask, type TaskRecord } from './records';

export function userName(ctx: AppContext, id: string | null): string | null {
  return id ? (ctx.registry.usersById.get(id)?.name ?? id) : null;
}

export function summarize(ctx: AppContext, row: TaskRecord): TaskSummary {
  return {
    id: row.id,
    itemId: row.item_id,
    status: row.status,
    round: row.submit_count,
    updatedAt: row.updated_at,
    workerId: row.worker_id,
    workerName: userName(ctx, row.worker_id),
  };
}

/** Media URLs for the image and audio objects of an item, flagged when the file is gone. */
export function mediaFor(project: LoadedProject, data: Record<string, unknown>): Record<string, MediaRef> {
  const media: Record<string, MediaRef> = {};
  for (const object of project.definition.objects) {
    if (object.type === 'text') continue;
    const value = data[fieldOf(object)];
    if (typeof value !== 'string') continue;
    const file = mediaPath(project, value);
    if (!file) {
      media[object.name] = { url: value, missing: false };
      continue;
    }
    const inside = isInside(project.dir, file);
    const rel = path.relative(project.dir, file).split(path.sep).map(encodeURIComponent).join('/');
    media[object.name] = { url: inside ? `/media/${project.id}/${rel}` : '', missing: !inside || !existsSync(file) };
  }
  return media;
}

export function roundsOf(ctx: AppContext, taskId: number): RoundRecord[] {
  const rows = ctx.db
    .prepare(
      `SELECT a.round, a.worker_id, a.result, a.submitted_at,
              r.decision, r.comment, r.failed_checks, r.reviewer_id, r.created_at AS reviewed_at
         FROM annotations a LEFT JOIN reviews r ON r.annotation_id = a.id
        WHERE a.task_id = ?
        ORDER BY a.round`,
    )
    .all(taskId) as {
    round: number;
    worker_id: string;
    result: string;
    submitted_at: number;
    decision: Decision | null;
    comment: string | null;
    failed_checks: string | null;
    reviewer_id: string | null;
    reviewed_at: number | null;
  }[];
  return rows.map((row) => ({
    round: row.round,
    workerId: row.worker_id,
    workerName: userName(ctx, row.worker_id) ?? row.worker_id,
    result: JSON.parse(row.result) as Annotation,
    submittedAt: row.submitted_at,
    review: row.decision
      ? {
          decision: row.decision,
          comment: row.comment ?? '',
          failedChecks: JSON.parse(row.failed_checks ?? '[]') as string[],
          reviewerId: row.reviewer_id!,
          reviewerName: userName(ctx, row.reviewer_id) ?? row.reviewer_id!,
          createdAt: row.reviewed_at!,
        }
      : null,
  }));
}

/**
 * One task as each role may see it: admins see every task, workers only their
 * own, reviewers only tasks that have been submitted at least once.
 */
export function getTaskDetail(ctx: AppContext, project: LoadedProject, taskId: number, viewerId: string, role: Role): TaskDetail {
  const row = getTask(ctx, project.id, taskId);
  if (!row) throw notFound(`There is no task #${taskId} in this project`);
  if (role === 'worker' && row.worker_id !== viewerId) throw forbidden('This task is not assigned to you');
  if (role === 'reviewer' && row.submit_count === 0) throw forbidden('This task has not been submitted yet');
  const data = getItemData(ctx, project.id, row.item_id);
  return {
    task: summarize(ctx, row),
    item: { id: row.item_id, data },
    media: mediaFor(project, data),
    rounds: roundsOf(ctx, row.id),
    ...(role === 'admin' ? { events: eventsOf(ctx, row.id) } : {}),
  };
}

export function eventsOf(ctx: AppContext, taskId: number): TaskEvent[] {
  const rows = ctx.db
    .prepare('SELECT type, actor_id, from_status, to_status, detail, created_at FROM events WHERE task_id = ? ORDER BY id')
    .all(taskId) as {
    type: string;
    actor_id: string;
    from_status: TaskStatus | null;
    to_status: TaskStatus | null;
    detail: string | null;
    created_at: number;
  }[];
  return rows.map((row) => ({
    type: row.type,
    actorId: row.actor_id,
    actorName: userName(ctx, row.actor_id) ?? row.actor_id,
    from: row.from_status,
    to: row.to_status,
    at: row.created_at,
    detail: row.detail === null ? null : (JSON.parse(row.detail) as unknown),
  }));
}
