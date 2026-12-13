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

/** Coordinates are percentages of the image width and height, so they do not depend on display size. */
const percent = (what: string) =>
  z
    .number({ error: `${what} must be a number` })
    .min(0, `${what} must be between 0 and 100`)
    .max(100, `${what} must be between 0 and 100`);
const size = (what: string) =>
  z
    .number({ error: `${what} must be a number` })
    .gt(0, `${what} must be more than 0`)
    .max(100, `${what} must be at most 100`);

/** Rounding in the browser can leave sums like 100.0000001. */
const EDGE = 100 + 1e-6;

export const bbox: ControlKind<BboxDef> = {
  type: 'bbox',
  def: BboxDef,
  perRegionAllowed: false,
  region: {
    objectType: 'image',
    noun: 'box',
    plural: 'boxes',
    fields: {
      x: percent('x').describe('Left edge, in percent of the image width'),
      y: percent('y').describe('Top edge, in percent of the image height'),
      width: size('width').describe('Width, in percent of the image width'),
      height: size('height').describe('Height, in percent of the image height'),
    },
    check: (box) => {
      const problems = [];
      if (box.x + box.width > EDGE) problems.push({ path: ['width'], message: 'the box goes past the right edge (x + width > 100)' });
      if (box.y + box.height > EDGE) problems.push({ path: ['height'], message: 'the box goes past the bottom edge (y + height > 100)' });
      return problems;
    },
    rules: ['x + width ≤ 100 and y + height ≤ 100 for every box (the box stays inside the image)'],
  },
};
