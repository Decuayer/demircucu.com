/**
 * Password policy numbers for the browser (forms, hints). Client-safe and free of zod, so the
 * sign-in form a page prefetches does not pull the validation library in.
 * Server-side policy: lib/validation/auth.ts (mirrors docs/security-review.md).
 */
export const PASSWORD_MIN_LENGTH = 10;
/** The bcrypt limit Supabase enforces. */
export const PASSWORD_MAX_BYTES = 72;
