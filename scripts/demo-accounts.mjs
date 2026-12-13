// The sample accounts in projects/users.yaml all share this password, so the
// scripts that drive the app (npm run e2e, npm run screenshots) can sign in.
// The README lists the same accounts under "Demo accounts".
export const DEMO_PASSWORD = 'label-demo-2026';

/** ada -> ada@example.com, the email of a sample user. */
export const demoEmail = (userId) => `${userId}@example.com`;
