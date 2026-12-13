import { z } from 'zod';
import { commonControlFields, uniqueList } from './common';
import type { ControlKind } from './types';

/** Draw boxes on an image; each box gets one label. */
export const BboxDef = z.strictObject({
  ...commonControlFields,
  type: z.literal('bbox'),
  target: z.string(),
  labels: uniqueList(z.string().min(1), 1, 'label'),
});
export type BboxDef = z.infer<typeof BboxDef>;

export const bbox: ControlKind<BboxDef> = {
  type: 'bbox',
  def: BboxDef,
  region: { objectType: 'image' },
  perRegionAllowed: false,
};
