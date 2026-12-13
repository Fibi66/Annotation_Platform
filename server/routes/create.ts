import { Router } from 'express';
import type { CreateProjectResponse, DraftCheckResponse, TemplatesResponse } from '../../shared/api';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import { badRequest } from '../http';
import { checkDraft, createProject, listTemplates } from '../services/create';

const text = (value: unknown, field: string, { optional = false } = {}): string | null => {
  if (value === undefined || value === null) {
    if (optional) return null;
    throw badRequest(`${field} is required`);
  }
  if (typeof value !== 'string') throw badRequest(`${field} must be text`);
  return value;
};

/** New projects: templates to start from, a live check of the definition, and saving it. */
export function createRoutes(ctx: AppContext): Router {
  const router = Router();

  router.get('/api/new-project/templates', requireUser(ctx), (_req, res) => {
    const body: TemplatesResponse = { templates: listTemplates(ctx, currentUser(res).id) };
    res.json(body);
  });

  router.post('/api/new-project/check', requireUser(ctx), (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const body: DraftCheckResponse = checkDraft(
      ctx,
      currentUser(res).id,
      text(b.yaml, 'yaml')!,
      text(b.from, 'from', { optional: true }),
      text(b.data, 'data', { optional: true }),
    );
    res.json(body);
  });

  router.post('/api/projects', requireUser(ctx), (req, res) => {
    const b = (req.body ?? {}) as Record<string, unknown>;
    const project = createProject(ctx, currentUser(res).id, {
      id: text(b.id, 'id')!,
      yaml: text(b.yaml, 'yaml')!,
      from: text(b.from, 'from', { optional: true }),
      data: text(b.data, 'data', { optional: true }),
    });
    const body: CreateProjectResponse = { id: project.id };
    res.status(201).json(body);
  });

  return router;
}
