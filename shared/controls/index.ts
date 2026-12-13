import { z } from 'zod';
import { bbox, BboxDef } from './bbox';
import { choice, ChoiceDef } from './choice';
import { segments, SegmentsDef } from './segments';
import { text, TextDef } from './text';

export { BboxDef, ChoiceDef, SegmentsDef, TextDef };
export type { ObjectType } from './types';

/** The control library. Register a new control kind here. */
export const controlKinds = { bbox, segments, choice, text };
export type ControlType = keyof typeof controlKinds;
export const CONTROL_TYPES = Object.keys(controlKinds) as ControlType[];

export const ControlDef = z.discriminatedUnion('type', [BboxDef, SegmentsDef, ChoiceDef, TextDef], {
  error: (iss) =>
    iss.code === 'invalid_union' ? `type must be one of ${CONTROL_TYPES.join(', ')}` : undefined,
});
export type ControlDef = z.infer<typeof ControlDef>;

export type RegionControlDef = BboxDef | SegmentsDef;
export type ValueControlDef = ChoiceDef | TextDef;
export type PerRegionControlDef = ValueControlDef & { perRegion: true; target: string };

export function isRegionControl(control: ControlDef): control is RegionControlDef {
  return controlKinds[control.type].region !== undefined;
}

export function isPerRegion(control: ControlDef): control is PerRegionControlDef {
  return (control.type === 'choice' || control.type === 'text') && control.perRegion === true && !!control.target;
}
