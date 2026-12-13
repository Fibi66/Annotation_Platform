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
  value: (def) => {
    const value = z.string({ error: (iss) => (iss.input === undefined ? 'This field is required' : 'Expected text') });
    return def.required ? value.refine((s) => s.trim() !== '', 'This field is required') : value;
  },
  valueRules: (def) => (def.required ? ['must contain more than spaces'] : []),
};
