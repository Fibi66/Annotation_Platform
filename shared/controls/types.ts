import type { z } from 'zod';

export type ObjectType = 'image' | 'audio' | 'text';

/**
 * One kind of control. Adding a control = one file here + one component in
 * web/src/controls, each registered in one line. Projects never touch this.
 */
export interface ControlKind<D extends { type: string }> {
  type: D['type'];
  /** How the control is written in project.yaml. */
  def: z.ZodType<D>;
  /** Region controls draw regions on an object of this type. */
  region?: { objectType: Exclude<ObjectType, 'text'> };
  /** Whether `perRegion: true` is allowed (the value then lives on each region). */
  perRegionAllowed: boolean;
}
