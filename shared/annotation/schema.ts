// The output format of a project, derived from its controls. The same schema
// checks an annotation in the browser before submitting and on the server when
// it arrives; the server's check is the one that counts.
import { z } from 'zod';
import type { Issue, PathSegment } from '../api';
import {
  controlKinds,
  isPerRegion,
  isRegionControl,
  type PerRegionControlDef,
  type RegionControlDef,
  type ValueControlDef,
} from '../controls';
import type { ControlKind } from '../controls/types';
import type { ProjectDefinition } from '../definition/schema';

/** An annotation: one key per control name. Region controls hold a list of regions. */
export type Annotation = Record<string, unknown>;

/** A box or a segment. Per-region control values are stored on the region under the control's name. */
export interface Region {
  id: string;
  label: string;
  [field: string]: unknown;
}

export function regionControlFor(def: ProjectDefinition, objectName: string): RegionControlDef | undefined {
  return def.controls.find((c): c is RegionControlDef => isRegionControl(c) && c.target === objectName);
}

/** The per-region controls whose values live on the regions of this region control. */
export function perRegionControlsOf(def: ProjectDefinition, control: RegionControlDef): PerRegionControlDef[] {
  return def.controls.filter(isPerRegion).filter((c) => c.target === control.target);
}

function valueSchema(control: ValueControlDef): z.ZodType {
  return (controlKinds[control.type] as unknown as ControlKind<ValueControlDef>).value!(control);
}

function regionListSchema(def: ProjectDefinition, control: RegionControlDef): z.ZodType {
  const kind = controlKinds[control.type].region!;
  const shape: Record<string, z.ZodType> = {
    id: z.string({ error: 'every region needs an id' }).min(1, 'every region needs an id').describe(`Names this ${kind.noun}; no two share one`),
    label: z
      .literal(control.labels as [string, ...string[]], {
        error: (iss) => (iss.input === undefined ? 'Pick a label' : `Pick one of: ${control.labels.join(', ')}`),
      })
      .describe(`What this ${kind.noun} marks`),
    ...(kind.fields as Record<string, z.ZodType>),
  };
  for (const perRegion of perRegionControlsOf(def, control)) {
    const value = valueSchema(perRegion);
    shape[perRegion.name] = (perRegion.required ? value : value.optional()).describe(perRegion.title ?? perRegion.name);
  }

  const region = z.strictObject(shape).superRefine((value, ctx) => {
    for (const problem of kind.check(value as Record<string, number>)) {
      ctx.addIssue({ code: 'custom', path: problem.path, message: problem.message });
    }
  });

  const list = z
    .array(region, {
      error: (iss) => (iss.input === undefined ? `Add at least one ${kind.noun}` : `Expected a list of ${kind.plural}`),
    })
    .superRefine((regions, ctx) => {
      const seen = new Set<string>();
      regions.forEach((r, i) => {
        const id = (r as { id: string }).id;
        if (seen.has(id)) ctx.addIssue({ code: 'custom', path: [i, 'id'], message: `another ${kind.noun} already has the id "${id}"` });
        seen.add(id);
      });
    });
  return (control.required ? list.min(1, `Add at least one ${kind.noun}`) : list.optional()).describe(control.title ?? control.name);
}

/**
 * Build the output schema from the controls: one key per control; region
 * controls hold a list of regions (coordinates in percent, times in seconds)
 * carrying their per-region values; unknown keys are rejected.
 */
export function buildAnnotationSchema(def: ProjectDefinition): z.ZodType<Annotation> {
  const shape: Record<string, z.ZodType> = {};
  for (const control of def.controls) {
    if (isPerRegion(control)) continue;
    if (isRegionControl(control)) {
      shape[control.name] = regionListSchema(def, control);
    } else {
      const value = valueSchema(control as ValueControlDef);
      shape[control.name] = (control.required ? value : value.optional()).describe(control.title ?? control.name);
    }
  }
  return z.strictObject(shape) as unknown as z.ZodType<Annotation>;
}

const valueRulesOf = (control: ValueControlDef): string[] =>
  (controlKinds[control.type] as unknown as ControlKind<ValueControlDef>).valueRules?.(control) ?? [];

/**
 * The rules the server checks that the exported JSON Schema cannot express,
 * in words, each starting with the place it applies to (like `regions[].comment`).
 */
export function rulesBeyondJsonSchema(def: ProjectDefinition): string[] {
  const rules: string[] = [];
  for (const control of def.controls) {
    if (isPerRegion(control)) continue;
    if (isRegionControl(control)) {
      const kind = controlKinds[control.type].region!;
      for (const rule of kind.rules) rules.push(`${control.name}: ${rule}`);
      rules.push(`${control.name}: no two ${kind.plural} have the same id`);
      for (const perRegion of perRegionControlsOf(def, control)) {
        for (const rule of valueRulesOf(perRegion)) rules.push(`${control.name}[].${perRegion.name}: ${rule}`);
      }
    } else {
      for (const rule of valueRulesOf(control as ValueControlDef)) rules.push(`${control.name}: ${rule}`);
    }
  }
  return rules;
}

/** The output format as JSON Schema, a description for people and other tools; the server's check is the real one. */
export function annotationJsonSchema(def: ProjectDefinition, schema: z.ZodType<Annotation>, version: string): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>;
  const { $schema, ...rest } = json;
  return {
    $schema,
    title: `${def.name}: one annotation`,
    description:
      `The answer a worker submits for one item. Made from the controls of project definition version ${version}. ` +
      'The server also checks rules this schema cannot express; they are listed under x-rules.',
    ...rest,
    'x-rules': rulesBeyondJsonSchema(def),
  };
}

/** Zod issues as API issues: one per problem, with the path to the bad value. */
export function toIssues(error: z.ZodError): Issue[] {
  return error.issues.flatMap((iss) => {
    const path = iss.path.filter((p): p is PathSegment => typeof p !== 'symbol');
    if (iss.code === 'unrecognized_keys') return iss.keys.map((key) => ({ path: [...path, key], message: `unknown field "${key}"` }));
    return [{ path, message: iss.message }];
  });
}

export function checkAnnotation(
  schema: z.ZodType<Annotation>,
  value: unknown,
): { ok: true; value: Annotation } | { ok: false; issues: Issue[] } {
  const parsed = schema.safeParse(value);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, issues: toIssues(parsed.error) };
}
