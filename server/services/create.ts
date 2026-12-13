// Making a new project in the app: start from a copy of a project I run (or a
// blank one), check the definition as it is written, then save the folder to
// storage/projects/<id>/ and serve it. Nothing in projects/ is changed.
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import {
  formatFileIssue,
  modalityOf,
  type CreateProjectRequest,
  type DraftCheckResponse,
  type MediaRef,
  type ProjectTemplate,
} from '../../shared/api';
import type { AppContext } from '../context';
import { badRequest, conflict, forbidden, HttpError } from '../http';
import { readDataFile } from '../projects/items';
import { checkDefinition, isInside, loadProject, PROJECT_ID, type LoadedProject } from '../projects/loader';
import { createdLabel } from '../projects/registry';
import { mediaFor } from './tasks';

/** Anyone who runs a project can start another one. */
export function canCreate(ctx: AppContext, userId: string): boolean {
  for (const project of ctx.registry.projects.values()) if (project.roles.get(userId) === 'admin') return true;
  return false;
}

function requireCreator(ctx: AppContext, userId: string) {
  if (!ctx.registry.createdDir) throw forbidden('This server cannot save new projects');
  if (!canCreate(ctx, userId)) throw forbidden('Only project admins can make new projects');
}

const BLANK_DATA = [
  { id: 'review-1', text: 'The battery lasts all day and charges in under an hour.' },
  { id: 'review-2', text: 'It stopped working after a week and support never answered.' },
  { id: 'review-3', text: 'Arrived on Tuesday, as promised.' },
]
  .map((item) => JSON.stringify(item))
  .join('\n');

function blankYaml(admin: string, worker: string, reviewer: string): string {
  return `name: New project
description: Label the tone of short product reviews.
instructions: |
  Read the review, then pick the tone that fits it best.
data:
  file: data/items.jsonl
members:
  admin: [${admin}]
  worker: [${worker}]
  reviewer: [${reviewer}]
objects:
  - name: review
    type: text
    title: Review
    value: $text
controls:
  - name: tone
    type: choice
    title: Tone
    options: [positive, negative, neutral]
    required: true
review:
  checklist:
    - The tone matches the review
`;
}

/** The project's YAML with a new name and me among its admins. */
function startingYaml(project: LoadedProject, userId: string): string {
  const doc = parseDocument(project.yaml);
  doc.set('name', `${project.definition.name} copy`);
  const admins = project.definition.members.admin;
  if (!admins.includes(userId)) doc.setIn(['members', 'admin'], doc.createNode([userId, ...admins], { flow: true }));
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false });
}

export function listTemplates(ctx: AppContext, userId: string): ProjectTemplate[] {
  requireCreator(ctx, userId);
  const others = ctx.registry.users.map((u) => u.id).filter((id) => id !== userId);
  const blank: ProjectTemplate = {
    from: null,
    name: 'Blank',
    modality: 'text',
    yaml: blankYaml(userId, others[0] ?? userId, others[1] ?? others[0] ?? userId),
    items: 0,
    data: BLANK_DATA,
  };
  const copies = [...ctx.registry.projects.values()]
    .filter((p) => p.roles.get(userId) === 'admin')
    .sort((a, b) => a.definition.name.localeCompare(b.definition.name))
    .map(
      (p): ProjectTemplate => ({
        from: p.id,
        name: p.definition.name,
        modality: modalityOf(p.definition),
        yaml: startingYaml(p, userId),
        items: readDataFile(p).entries.length,
        data: null,
      }),
    );
  return [blank, ...copies];
}

/** A template I may copy: a project I run. */
function templateFor(ctx: AppContext, userId: string, from: string): LoadedProject {
  const project = ctx.registry.projects.get(from);
  if (!project || project.roles.get(userId) !== 'admin') throw badRequest(`You cannot copy "${from}": it is not a project you run`);
  return project;
}

/** The first usable item of JSON Lines, JSON or YAML data, for the preview. */
function firstItem(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const candidates: unknown[] = [];
  try {
    const whole = trimmed.startsWith('[') ? JSON.parse(trimmed) : parseDocument(trimmed).toJS();
    if (Array.isArray(whole)) candidates.push(...whole.slice(0, 1));
  } catch {
    // Not one JSON or YAML document: try the first line as JSON Lines.
  }
  if (!candidates.length) {
    try {
      candidates.push(JSON.parse(trimmed.split('\n')[0]));
    } catch {
      return null;
    }
  }
  const item = candidates[0];
  return item && typeof item === 'object' && !Array.isArray(item) ? (item as Record<string, unknown>) : null;
}

/** Check a definition as it is being written, and find an item for its preview. */
export function checkDraft(ctx: AppContext, userId: string, yaml: string, from: string | null, data?: string | null): DraftCheckResponse {
  requireCreator(ctx, userId);
  const template = from ? templateFor(ctx, userId, from) : null;
  const userIds = new Set(ctx.registry.users.map((u) => u.id));
  const { definition, issues } = checkDefinition(yaml, 'project.yaml', userIds);
  if (definition && !definition.members.admin.includes(userId)) {
    issues.push({ file: 'project.yaml', line: 1, col: 1, path: 'members.admin', message: `add yourself ("${userId}") as an admin` });
  }

  let sample: DraftCheckResponse['sample'] = null;
  if (definition) {
    if (template) {
      const first = readDataFile(template).entries[0];
      // Media paths in the copied items are relative to the copied folder, so they resolve in the template's.
      if (first) sample = { item: { id: first.id, data: first.data }, media: mediaFor({ ...template, definition }, first.data) };
    } else if (data) {
      const item = firstItem(data);
      if (item) {
        const media: Record<string, MediaRef> = {};
        for (const object of definition.objects) {
          const value = item[object.value.slice(1)];
          if (object.type !== 'text' && typeof value === 'string') {
            media[object.name] = /^https?:\/\//i.test(value) ? { url: value, missing: false } : { url: '', missing: true };
          }
        }
        sample = { item: { id: String(item.id ?? 'sample'), data: item }, media };
      }
    }
  }
  return { issues, definition: definition ?? null, sample };
}

/**
 * Save a new project: write it to a hidden draft folder, load it with the same
 * checks as at startup, then move it into place and start serving it.
 */
export function createProject(ctx: AppContext, userId: string, request: CreateProjectRequest): LoadedProject {
  requireCreator(ctx, userId);
  const createdDir = ctx.registry.createdDir!;
  const { id, yaml, from, data } = request;
  if (!PROJECT_ID.test(id) || id.length > 60) {
    throw badRequest('The id must be lowercase letters, digits and "-", starting with a letter or digit');
  }
  const finalDir = path.join(createdDir, id);
  if (ctx.registry.projects.has(id) || existsSync(path.join(ctx.registry.projectsDir, id)) || existsSync(finalDir)) {
    throw conflict('id_taken', `There is already a project with the id "${id}"`);
  }
  const template = from ? templateFor(ctx, userId, from) : null;
  if (!template && !data?.trim()) throw badRequest('Add some items, or start from a project to copy its items');

  const check = checkDraft(ctx, userId, yaml, null);
  if (check.issues.length || !check.definition) {
    const first = check.issues[0];
    throw new HttpError(422, 'invalid_definition', first ? formatFileIssue(first) : 'project.yaml has problems');
  }

  mkdirSync(createdDir, { recursive: true });
  const draft = path.join(createdDir, `.draft-${randomBytes(6).toString('hex')}`);
  try {
    if (template) {
      cpSync(template.dir, draft, {
        recursive: true,
        filter: (source) => source === template.dir || !(path.dirname(source) === template.dir && path.basename(source) === 'project.yaml'),
      });
    } else {
      mkdirSync(draft, { recursive: true });
    }
    if (!template || data?.trim()) {
      const dataFile = path.resolve(draft, check.definition.data.file);
      if (!isInside(draft, dataFile)) throw badRequest('data.file must be inside the project folder');
      mkdirSync(path.dirname(dataFile), { recursive: true });
      writeFileSync(dataFile, `${data!.trim()}\n`);
    }
    writeFileSync(path.join(draft, 'project.yaml'), yaml.endsWith('\n') ? yaml : `${yaml}\n`);

    const userIds = new Set(ctx.registry.users.map((u) => u.id));
    const file = `${createdLabel(createdDir)}/${id}/project.yaml`;
    const checked = loadProject(draft, file, userIds, id);
    if (!checked.project) {
      throw new HttpError(422, 'invalid_definition', formatFileIssue(checked.issues[0]));
    }
    renameSync(draft, finalDir);
  } finally {
    rmSync(draft, { recursive: true, force: true });
  }

  const userIds = new Set(ctx.registry.users.map((u) => u.id));
  const loaded = loadProject(finalDir, `${createdLabel(createdDir)}/${id}/project.yaml`, userIds);
  if (!loaded.project) throw new Error(`the new project ${id} did not load: ${loaded.issues.map(formatFileIssue).join('; ')}`);
  ctx.registry.projects.set(id, loaded.project);
  return loaded.project;
}
