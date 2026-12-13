import express from 'express';
import type { AppContext } from './context';
import { errorHandler, notFound } from './http';
import { adminRoutes } from './routes/admin';
import { mediaRoutes } from './routes/media';
import { portalRoutes } from './routes/portal';
import { projectRoutes } from './routes/projects';
import { createRoutes } from './routes/create';
import { reviewRoutes } from './routes/review';
import { sessionRoutes } from './routes/session';
import { workRoutes } from './routes/work';

/** The HTTP app without the page middleware, so tests can run it on its own. */
export function createApp(ctx: AppContext): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '1mb' }));

  app.use(sessionRoutes(ctx));
  app.use(portalRoutes(ctx));
  app.use(createRoutes(ctx));
  app.use(projectRoutes(ctx));
  app.use(adminRoutes(ctx));
  app.use(workRoutes(ctx));
  app.use(reviewRoutes(ctx));
  app.use(mediaRoutes(ctx));

  app.use('/api', () => {
    throw notFound('There is no such API endpoint');
  });
  app.use(errorHandler);
  return app;
}
