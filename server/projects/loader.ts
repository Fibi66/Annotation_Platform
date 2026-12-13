import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import { buildAnnotationSchema, type Annotation } from '../../shared/annotation/schema';
import { ROLES, type FileIssue, type Role } from '../../shared/api';
import {
  crossCheck,
  definitionErrors,
  ProjectDefinitionSchema,
  type ProjectDefinition,
} from '../../shared/definition/schema';
import { YamlFile } from './yaml';

/** A project that passed every check and is served. */
export interface LoadedProject {
  id: string;
  /** Absolute path of the project folder. */
  dir: string;
  /** Path used in messages, like projects/<id>/project.yaml. */
  file: string;
  /** project.yaml as written, shown on the admin's Definition tab. */
  yaml: string;
  definition: ProjectDefinition;
  /** Hash of the parts that are frozen once tasks exist. */
  version: string;
  roles: Map<string, Role>;
  /** The output format derived from the controls; every submission is checked against it. */
  annotationSchema: z.ZodType<Annotation>;
}

/** The folder name is the project id and appears in URLs. */
export const PROJECT_ID = /^[a-z0-9][a-z0-9-]*$/;

export function isInside(dir: string, target: string): boolean {
  const rel = path.relative(dir, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/** JSON with sorted keys, so the same definition always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Version of the parts that decide how a task is annotated and reviewed:
 * objects, controls and the review checklist. Name, description,
 * instructions, members and the data file are not part of it.
 */
export function definitionVersion(def: ProjectDefinition): string {
  const frozen = { objects: def.objects, controls: def.controls, review: def.review };
  return createHash('sha256').update(canonicalJson(frozen)).digest('hex').slice(0, 12);
}

/** Read and check one project folder. Returns the project, or every problem found. */
export function loadProject(
  dir: string,
  file: string,
  userIds: ReadonlySet<string>,
): { project?: LoadedProject; issues: FileIssue[] } {
  const id = path.basename(dir);
  const at = (message: string): FileIssue => ({ file, line: 1, col: 1, path: '', message });
  if (!PROJECT_ID.test(id)) {
    return { issues: [at(`the folder name "${id}" is the project id: use lowercase letters, digits and "-"`)] };
  }

  let text: string;
  try {
    text = readFileSync(path.join(dir, 'project.yaml'), 'utf8');
  } catch {
    return { issues: [at('project.yaml not found in this folder')] };
  }

  const yaml = new YamlFile(file, text);
  const syntax = yaml.syntaxIssues();
  if (syntax.length) return { issues: syntax };

  const parsed = ProjectDefinitionSchema.safeParse(yaml.toJS(), { error: definitionErrors });
  if (!parsed.success) return { issues: yaml.zodIssues(parsed.error.issues) };
  const definition = parsed.data;

  const issues = crossCheck(definition, userIds).map((i) => yaml.issue(i.path, i.message, i.key));
  const dataFile = path.resolve(dir, definition.data.file);
  if (!isInside(dir, dataFile)) {
    issues.push(yaml.issue(['data', 'file'], 'the data file must be inside the project folder'));
  } else if (!existsSync(dataFile) || !statSync(dataFile).isFile()) {
    issues.push(yaml.issue(['data', 'file'], `file not found: ${definition.data.file}`));
  }
  if (issues.length) return { issues: issues.sort((a, b) => a.line - b.line || a.col - b.col) };

  const roles = new Map<string, Role>();
  for (const role of ROLES) for (const id of definition.members[role]) roles.set(id, role);

  return {
    project: {
      id,
      dir,
      file,
      yaml: text,
      definition,
      version: definitionVersion(definition),
      roles,
      annotationSchema: buildAnnotationSchema(definition),
    },
    issues: [],
  };
}
