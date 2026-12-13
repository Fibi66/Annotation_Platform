import { z } from 'zod';
import { commonControlFields, uniqueList } from './common';
import type { ControlKind } from './types';

/** Mark time ranges on an audio clip; each range gets one label. */
export const SegmentsDef = z.strictObject({
  ...commonControlFields,
  type: z.literal('segments'),
  target: z.string(),
  labels: uniqueList(z.string().min(1), 1, 'label'),
});
export type SegmentsDef = z.infer<typeof SegmentsDef>;

export const segments: ControlKind<SegmentsDef> = {
  type: 'segments',
  def: SegmentsDef,
  region: { objectType: 'audio' },
  perRegionAllowed: false,
};
