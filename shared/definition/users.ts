import { z } from 'zod';

export const USER_ID = /^[a-z][a-z0-9_-]*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** What `npm run set-password` writes: scrypt with its cost settings, a salt and the key, base64url. */
export const PASSWORD_HASH = /^\$scrypt\$ln=\d{1,2},r=\d{1,2},p=\d{1,2}\$[A-Za-z0-9_-]{16,}\$[A-Za-z0-9_-]{32,}$/;

/** projects/users.yaml: everyone who can sign in, shared by all projects. */
export const UsersFileSchema = z
  .strictObject({
    users: z
      .array(
        z.strictObject({
          id: z.string().regex(USER_ID, 'use lowercase letters, digits, "-" and "_", starting with a letter'),
          name: z.string().min(1, 'name must not be empty'),
          email: z.string().regex(EMAIL, 'must be an email address, like ada@example.com'),
          /** Absent: the user cannot sign in yet. */
          password: z.string().regex(PASSWORD_HASH, 'must be a password hash; set it with npm run set-password').optional(),
        }),
      )
      .min(1, 'list at least one user'),
  })
  .superRefine((file, ctx) => {
    const ids = new Set<string>();
    const emails = new Set<string>();
    file.users.forEach((user, i) => {
      if (ids.has(user.id)) ctx.addIssue({ code: 'custom', path: ['users', i, 'id'], message: `duplicate user id "${user.id}"` });
      ids.add(user.id);
      const email = user.email.toLowerCase();
      if (emails.has(email)) ctx.addIssue({ code: 'custom', path: ['users', i, 'email'], message: `duplicate email "${user.email}"` });
      emails.add(email);
    });
  });

export type UsersFile = z.infer<typeof UsersFileSchema>;
export type Account = UsersFile['users'][number];
