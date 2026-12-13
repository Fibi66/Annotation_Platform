import { z } from 'zod';
import { commonControlFields } from './common';
import type { ControlKind } from './types';

/** A free-text box. */
export const TextDef = z.strictObject({
  ...commonControlFields,
  type: z.literal('text'),
  placeholder: z.string().optional(),
  perRegion: z.boolean().optional(),
  target: z.string().optional(),
});
export type TextDef = z.infer<typeof TextDef>;

export const text: ControlKind<TextDef> = {
  type: 'text',
  def: TextDef,
  perRegionAllowed: true,
};
