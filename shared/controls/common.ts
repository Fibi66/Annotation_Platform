import { z } from 'zod';

/** Object and control names become field names in the annotation, so they are restricted. */
export const NAME = /^[a-z][a-z0-9_]*$/;

export const nameField = z.string().regex(NAME, 'use lowercase letters, digits and "_", starting with a letter');

/** Fields every control has. */
export const commonControlFields = {
  name: nameField,
  title: z.string().optional(),
  hint: z.string().optional(),
  required: z.boolean().optional(),
};

/** A list with no repeated values; repeats are reported at their own index. */
export function uniqueList<T extends z.ZodType>(item: T, min: number, what: string) {
  return z
    .array(item)
    .min(min, `list at least ${min === 1 ? 'one' : min} ${what}`)
    .superRefine((list, ctx) => {
      const seen = new Set<unknown>();
      list.forEach((value, i) => {
        if (seen.has(value)) ctx.addIssue({ code: 'custom', path: [i], message: `${JSON.stringify(value)} is listed twice` });
        seen.add(value);
      });
    });
}
