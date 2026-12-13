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

/** Times are in seconds from the start of the clip. */
export const segments: ControlKind<SegmentsDef> = {
  type: 'segments',
  def: SegmentsDef,
  perRegionAllowed: false,
  region: {
    objectType: 'audio',
    noun: 'segment',
    plural: 'segments',
    fields: {
      start: z.number({ error: 'start must be a number of seconds' }).min(0, 'start must not be negative'),
      end: z.number({ error: 'end must be a number of seconds' }),
    },
    check: (segment) => (segment.end > segment.start ? [] : [{ path: ['end'], message: 'end must be after start' }]),
    rules: ['end > start for every segment', 'segments stay within the clip (the page clamps them; the server does not compare with the audio length)'],
  },
};
