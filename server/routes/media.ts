import { Router } from 'express';
import { realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { currentProject, projectAccess } from '../access';
import { requireUser } from '../auth';
import type { AppContext } from '../context';
import { notFound } from '../http';
import { isInside } from '../projects/loader';

/** Only media files are served, never project.yaml or the data file. */
const MEDIA_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
};

/** Resolve a requested path to a media file inside the project folder, or null. */
export function resolveMedia(projectDir: string, segments: string[]): { file: string; type: string } | null {
  const type = MEDIA_TYPES[path.extname(segments.at(-1) ?? '').toLowerCase()];
  if (!type) return null;
  const file = path.resolve(projectDir, ...segments);
  if (!isInside(projectDir, file)) return null;
  try {
    // Follow links, then check again: a link must not lead out of the folder.
    const real = realpathSync(file);
    if (!isInside(realpathSync(projectDir), real) || !statSync(real).isFile()) return null;
    return { file: real, type };
  } catch {
    return null;
  }
}

/** Media of a project, for its members only. Supports range requests, so audio can seek. */
export function mediaRoutes(ctx: AppContext): Router {
  const router = Router();
  router.get('/media/:pid/*path', requireUser(ctx), projectAccess(ctx), (req, res) => {
    const segments = ([] as string[]).concat(req.params.path as string | string[]);
    const media = resolveMedia(currentProject(res).dir, segments);
    if (!media) throw notFound('There is no such media file in this project');
    res.type(media.type);
    res.sendFile(media.file, { dotfiles: 'deny', headers: { 'Cache-Control': 'private, max-age=300' } });
  });
  return router;
}
