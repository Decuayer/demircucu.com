/**
 * Signed-in admin session for E2E (phase 9, E2E stability). `e2e/auth.setup.ts` signs the E2E
 * admin in once through the real login form and saves the cookies here; admin tests reuse them
 * with `test.use({ storageState: ADMIN_STATE })` instead of filling the form in every test, which
 * under a fully parallel run was the slowest and flakiest step. No test signs the admin out, so
 * the shared session stays valid for the whole run (local Supabase tokens last an hour).
 */
export const ADMIN_STATE = "e2e/.auth/admin.json";
