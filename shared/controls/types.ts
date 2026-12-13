import type { z } from 'zod';

export type ObjectType = 'image' | 'audio' | 'text';

/** A problem found by a region's own cross-field check, relative to the region. */
export interface RegionProblem {
  path: string[];
  message: string;
}

/**
 * One kind of control. Adding a control = one file here + one component in
 * web/src/controls, each registered in one line. Projects never touch this.
 */
export interface ControlKind<D extends { type: string }> {
  type: D['type'];
  /** How the control is written in project.yaml. */
  def: z.ZodType<D>;
  /** Whether `perRegion: true` is allowed (the value then lives on each region). */
  perRegionAllowed: boolean;
  /** Region controls draw regions on an object of this type. */
  region?: {
    objectType: Exclude<ObjectType, 'text'>;
    /** What one region is called in messages, and more than one. */
    noun: string;
    plural: string;
    /** Fields of every region besides id and label: coordinates or times. */
    fields: z.ZodRawShape;
    /** Rules across fields of one region, which JSON Schema cannot express. */
    check: (region: Record<string, number>) => RegionProblem[];
    /** The same rules in words, listed next to the exported JSON Schema. */
    rules: string[];
  };
  /** Choice and text: the rule for the value, at the top level or on each region. */
  value?: (def: D) => z.ZodType;
  /** Rules on that value which JSON Schema cannot express, in words. */
  valueRules?: (def: D) => string[];
}
