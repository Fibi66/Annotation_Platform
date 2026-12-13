import { Router } from 'express';
import { currentProject, projectAccess } from '../access';
import { currentUser, requireUser } from '../auth';
import type { AppContext } from '../context';
import { parseReviewRequest, reviewQueue, reviewTask } from '../services/review';
import { taskId } from './work';

export function reviewRoutes(ctx: AppContext): Router {
  const router = Router();
  const reviewer = [requireUser(ctx), projectAccess(ctx, 'reviewer')];

  router.get('/api/projects/:pid/review/tasks', ...reviewer, (_req, res) => {
    res.json(reviewQueue(ctx, currentProject(res), currentUser(res).id));
  });

  router.post('/api/projects/:pid/review/tasks/:tid', ...reviewer, (req, res) => {
    const project = currentProject(res);
    const review = parseReviewRequest(req.body, project.definition.review.checklist.length);
    res.json(reviewTask(ctx, project, taskId(req.params.tid), currentUser(res).id, review));
  });

  return router;
}
