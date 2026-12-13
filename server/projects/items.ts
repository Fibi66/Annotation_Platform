import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ItemProblem } from '../../shared/api';
import type { ObjectDef } from '../../shared/definition/schema';
import { isInside, type LoadedProject } from './loader';
import { YamlFile } from './yaml';

export interface DataEntry {
  /** 1-based position in the file (the line number for .jsonl). */
  index: number;
  id: string;
  data: Record<string, unknown>;
}

export interface DataFileResult {
  entries: DataEntry[];
  problems: ItemProblem[];
  /** Set when the file as a whole cannot be read; then there are no entries. */
  fileError?: string;
}

const isUrl = (value: string) => /^https?:\/\//i.test(value);

/** The data field an object shows: `$image` -> `image`. */
export function fieldOf(object: ObjectDef): string {
  return object.value.slice(1);
}

/** Absolute path of a media file named in an item, or null for web URLs. */
export function mediaPath(project: LoadedProject, value: string): string | null {
  return isUrl(value) ? null : path.resolve(project.dir, value);
}

/** Check one item against the objects of the project. Returns the reasons it cannot be used. */
export function checkItem(project: LoadedProject, data: Record<string, unknown>): string[] {
  const reasons: string[] = [];
  for (const object of project.definition.objects) {
    const field = fieldOf(object);
    const value = data[field];
    if (value === undefined || value === null) {
      reasons.push(`missing field "${field}"`);
      continue;
    }
    if (typeof value !== 'string') {
      reasons.push(`field "${field}" must be ${object.type === 'text' ? 'text' : 'a file path or URL'}`);
      continue;
    }
    if (object.type === 'text' || isUrl(value)) continue;
    const file = path.resolve(project.dir, value);
    if (!isInside(project.dir, file)) reasons.push(`"${value}" points outside the project folder`);
    else if (!existsSync(file)) reasons.push(`file not found: ${value}`);
  }
  return reasons;
}

/** Media fields of an item whose files are gone (checked when a task is shown or submitted). */
export function missingMedia(project: LoadedProject, data: Record<string, unknown>): string[] {
  const missing: string[] = [];
  for (const object of project.definition.objects) {
    if (object.type === 'text') continue;
    const value = data[fieldOf(object)];
    if (typeof value !== 'string' || isUrl(value)) continue;
    const file = path.resolve(project.dir, value);
    if (!isInside(project.dir, file) || !existsSync(file)) missing.push(value);
  }
  return missing;
}

function parseRecords(project: LoadedProject, file: string, text: string): { records: { index: number; value: unknown }[]; error?: string; bad: ItemProblem[] } {
  const bad: ItemProblem[] = [];
  if (file.toLowerCase().endsWith('.jsonl')) {
    const records: { index: number; value: unknown }[] = [];
    text.split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      try {
        records.push({ index: i + 1, value: JSON.parse(line) });
      } catch {
        bad.push({ index: i + 1, reason: 'this line is not valid JSON' });
      }
    });
    return { records, bad };
  }
  const yaml = new YamlFile(project.definition.data.file, text);
  const syntax = yaml.syntaxIssues();
  if (syntax.length) return { records: [], bad, error: `${syntax[0].line}:${syntax[0].col} ${syntax[0].message}` };
  const value = yaml.toJS();
  if (!Array.isArray(value)) return { records: [], bad, error: 'the data file must be a list of items' };
  return { records: value.map((v, i) => ({ index: i + 1, value: v })), bad };
}

/** Read the project's data file and sort the items into usable entries and problems. */
export function readDataFile(project: LoadedProject): DataFileResult {
  const file = path.resolve(project.dir, project.definition.data.file);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return { entries: [], problems: [], fileError: `cannot read ${project.definition.data.file}` };
  }
  const { records, bad, error } = parseRecords(project, file, text);
  if (error) return { entries: [], problems: [], fileError: error };

  const entries: DataEntry[] = [];
  const problems: ItemProblem[] = [...bad];
  const seen = new Map<string, number>();
  for (const { index, value } of records) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      problems.push({ index, reason: 'an item must be a map of fields' });
      continue;
    }
    const data = value as Record<string, unknown>;
    const rawId = data.id;
    if ((typeof rawId !== 'string' && typeof rawId !== 'number') || String(rawId).trim() === '') {
      problems.push({ index, reason: 'missing "id" (text or a number)' });
      continue;
    }
    const id = String(rawId);
    if (seen.has(id)) {
      problems.push({ index, id, reason: `the id "${id}" is also used by item ${seen.get(id)}` });
      continue;
    }
    seen.set(id, index);
    const reasons = checkItem(project, data);
    if (reasons.length) problems.push({ index, id, reason: reasons.join('; ') });
    else entries.push({ index, id, data: { ...data, id } });
  }
  return { entries, problems: problems.sort((a, b) => a.index - b.index) };
}
