import { z } from 'zod';
import { commonControlFields, uniqueList } from './common';
import type { ControlKind } from './types';

/** Pick one option. Options can be words or numbers. */
export const ChoiceDef = z.strictObject({
  ...commonControlFields,
  type: z.literal('choice'),
  options: uniqueList(z.union([z.string().min(1), z.number()]), 2, 'options'),
  perRegion: z.boolean().optional(),
  target: z.string().optional(),
});
export type ChoiceDef = z.infer<typeof ChoiceDef>;

export const choice: ControlKind<ChoiceDef> = {
  type: 'choice',
  def: ChoiceDef,
  perRegionAllowed: true,
  value: (def) =>
    z.literal(def.options as [string | number, ...(string | number)[]], {
      error: (iss) => (iss.input === undefined ? 'Pick an answer' : `Pick one of: ${def.options.join(', ')}`),
    }),
};
