import type { RequestHandler, Response } from 'express';
import type { Role } from '../shared/api';
import { currentUser } from './auth';
import type { AppContext } from './context';
import { forbidden, notFound } from './http';
import type { LoadedProject } from './projects/loader';

const article = (role: Role) => (role === 'admin' ? 'an' : 'a');

/**
 * Load the project in :pid and check the signed-in user's role in it.
 * With no roles listed, any member passes. Hiding links in the pages is only a
 * convenience; this check is what enforces access.
 */
export function projectAccess(ctx: AppContext, ...allowed: Role[]): RequestHandler {
  return (req, res, next) => {
    const pid = String(req.params.pid);
    const project = ctx.registry.projects.get(pid);
    if (!project) throw notFound(`There is no project "${pid}"`);
    const role = project.roles.get(currentUser(res).id);
    if (!role) throw forbidden('You are not a member of this project');
    if (allowed.length && !allowed.includes(role)) {
      throw forbidden(`You are not ${article(allowed[0])} ${allowed[0]} on this project`);
    }
    res.locals.project = project;
    res.locals.role = role;
    next();
  };
}

export function currentProject(res: Response): LoadedProject {
  return res.locals.project as LoadedProject;
}

export function currentRole(res: Response): Role {
  return res.locals.role as Role;
}
