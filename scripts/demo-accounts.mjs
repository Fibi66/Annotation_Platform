// The three accounts in projects/users.yaml (Ada the admin, Sam the worker and
// Lin the reviewer) share this password, so the scripts that drive the app
// (npm run e2e, npm run screenshots) can sign in. The README lists the same
// accounts under "Demo accounts".
export const DEMO_PASSWORD = 'label';

/** ada -> ada@example.com, the email of a sample user. */
export const demoEmail = (userId) => `${userId}@example.com`;
