import { z } from 'zod';

export const USER_ID = /^[a-z][a-z0-9_-]*$/;

/** projects/users.yaml: everyone who can sign in, shared by all projects. */
export const UsersFileSchema = z
  .strictObject({
    users: z
      .array(
        z.strictObject({
          id: z.string().regex(USER_ID, 'use lowercase letters, digits, "-" and "_", starting with a letter'),
          name: z.string().min(1, 'name must not be empty'),
        }),
      )
      .min(1, 'list at least one user'),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.users.forEach((user, i) => {
      if (seen.has(user.id)) ctx.addIssue({ code: 'custom', path: ['users', i, 'id'], message: `duplicate user id "${user.id}"` });
      seen.add(user.id);
    });
  });

export type UsersFile = z.infer<typeof UsersFileSchema>;
