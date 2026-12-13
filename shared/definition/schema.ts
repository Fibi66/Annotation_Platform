import { z } from 'zod';
import { ROLES, type PathSegment, type Role } from '../api';
import { ControlDef, controlKinds, isRegionControl, type RegionControlDef } from '../controls';
import { nameField } from '../controls/common';

/** Something shown to the annotator: an image, an audio clip, or a block of text or code. */
export const ObjectDef = z.strictObject({
  name: nameField,
  type: z.enum(['image', 'audio', 'text']),
  value: z.string().regex(/^\$[A-Za-z_][A-Za-z0-9_]*$/, 'write it as "$field", where field is a key in each data item'),
  title: z.string().optional(),
  language: z.string().optional(),
});
export type ObjectDef = z.infer<typeof ObjectDef>;

const memberList = (role: Role) => z.array(z.string()).min(1, `add at least one ${role}`);

/** project.yaml */
export const ProjectDefinitionSchema = z.strictObject({
  name: z.string().min(1, 'name must not be empty'),
  description: z.string().optional(),
  instructions: z.string().optional(),
  data: z.strictObject({
    file: z.string().regex(/\.(ya?ml|json|jsonl)$/i, 'the data file must end in .yaml, .yml, .json or .jsonl'),
  }),
  members: z.strictObject({
    admin: memberList('admin'),
    worker: memberList('worker'),
    reviewer: memberList('reviewer'),
  }),
  objects: z.array(ObjectDef).min(1, 'add at least one object'),
  controls: z.array(ControlDef).min(1, 'add at least one control'),
  review: z.strictObject({
    checklist: z.array(z.string().min(1)).min(1, 'add at least one checklist item'),
  }),
});
export type ProjectDefinition = z.infer<typeof ProjectDefinitionSchema>;

/** Clearer messages than Zod's defaults for people editing YAML by hand. */
export const definitionErrors: z.core.$ZodErrorMap = (iss) => {
  if (iss.code === 'invalid_type' && iss.input === undefined) return 'required field is missing';
  if (iss.code === 'invalid_type') return `expected ${iss.expected}, got ${describe(iss.input)}`;
  if (iss.code === 'invalid_value') return `must be one of ${iss.values.map((v) => JSON.stringify(v)).join(', ')}`;
  return undefined;
};

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'object') return 'a map';
  return `${typeof value} ${JSON.stringify(value)}`;
}

export interface DefinitionIssue {
  path: PathSegment[];
  message: string;
  /** Set when the problem is a field name: points at the key instead of its value. */
  key?: string;
}

/**
 * Checks that span fields: names, targets, per-region controls, members.
 * Runs after the schema check passes. `userIds` comes from users.yaml.
 */
export function crossCheck(def: ProjectDefinition, userIds: ReadonlySet<string>): DefinitionIssue[] {
  const issues: DefinitionIssue[] = [];

  // Names are unique across objects and controls: they become field names.
  const used = new Set<string>();
  const claim = (name: string, path: PathSegment[]) => {
    if (used.has(name)) issues.push({ path, message: `the name "${name}" is already used by another object or control` });
    used.add(name);
  };
  def.objects.forEach((o, i) => claim(o.name, ['objects', i, 'name']));
  def.controls.forEach((c, i) => claim(c.name, ['controls', i, 'name']));

  def.objects.forEach((o, i) => {
    if (o.language !== undefined && o.type !== 'text') {
      issues.push({ path: ['objects', i, 'language'], message: 'only text objects can have a language' });
    }
  });

  // Region controls: target an object of the right type, at most one per object.
  const objects = new Map(def.objects.map((o) => [o.name, o]));
  const regionControlOf = new Map<string, RegionControlDef>();
  let regionTargetsOk = true;
  def.controls.forEach((c, i) => {
    if (!isRegionControl(c)) return;
    const wanted = controlKinds[c.type].region!.objectType;
    const target = objects.get(c.target);
    const path = ['controls', i, 'target'];
    if (!target) {
      regionTargetsOk = false;
      issues.push({ path, message: `no object named "${c.target}"` });
    } else if (target.type !== wanted) {
      regionTargetsOk = false;
      issues.push({ path, message: `a ${c.type} control needs an ${wanted} object, but "${c.target}" is ${target.type}` });
    } else if (regionControlOf.has(c.target)) {
      issues.push({
        path,
        message: `object "${c.target}" already has a region control ("${regionControlOf.get(c.target)!.name}"); an object takes at most one`,
      });
    } else regionControlOf.set(c.target, c);
  });

  // Per-region controls attach to the regions on their target object.
  def.controls.forEach((c, i) => {
    if (c.type !== 'choice' && c.type !== 'text') return;
    if (c.perRegion) {
      if (c.target === undefined) {
        issues.push({ path: ['controls', i], key: 'perRegion', message: 'perRegion needs a target: the object whose regions it belongs to' });
      } else if (!objects.has(c.target)) {
        issues.push({ path: ['controls', i, 'target'], message: `no object named "${c.target}"` });
      } else if (!regionControlOf.has(c.target) && regionTargetsOk) {
        // Skipped while a region control's own target is broken: that error explains this one.
        issues.push({
          path: ['controls', i, 'target'],
          message: `object "${c.target}" has no bbox or segments control, so there are no regions to attach to`,
        });
      }
    } else if (c.target !== undefined) {
      issues.push({ path: ['controls', i], key: 'target', message: 'only a control with perRegion: true takes a target' });
    }
  });

  // Members exist in users.yaml and have one role each.
  const roleOf = new Map<string, Role>();
  for (const role of ROLES) {
    def.members[role].forEach((id, i) => {
      const path = ['members', role, i];
      if (!userIds.has(id)) issues.push({ path, message: `there is no user "${id}" in users.yaml` });
      else if (roleOf.has(id)) issues.push({ path, message: `"${id}" is already ${roleOf.get(id)}; a person has one role per project` });
      roleOf.set(id, role);
    });
  }

  return issues;
}
