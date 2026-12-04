import { ADMIN, adminClient, clearRateLimits, sql } from "./helpers/supabase";

/**
 * Creates (or resets) the E2E admin account, promotes its profile and finishes its onboarding
 * (username confirmed, `app_metadata.onboarded` in the token), so the proxy does not send it to
 * the onboarding page.
 */
export default async function globalSetup(): Promise<void> {
  const admin = adminClient();
  const existing = await sql<{ id: string }>(`SELECT id FROM auth.users WHERE email = $1`, [
    ADMIN.email,
  ]);
  let id = existing[0]?.id;
  if (id) {
    await admin.auth.admin.updateUserById(id, {
      password: ADMIN.password,
      app_metadata: { onboarded: true },
    });
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: ADMIN.email,
      password: ADMIN.password,
      email_confirm: true,
      user_metadata: { name: "E2E Admin" },
      app_metadata: { onboarded: true },
    });
    if (error || !data.user) throw error ?? new Error("could not create admin");
    id = data.user.id;
  }
  // Promotion is a manual database step by design; the trigger always creates USER profiles.
  await sql(
    `UPDATE public."Profile" SET role = 'ADMIN', username = 'e2e.admin',
       "usernameConfirmedAt" = COALESCE("usernameConfirmedAt", now()),
       "onboardingCompletedAt" = COALESCE("onboardingCompletedAt", now())
     WHERE id = $1`,
    [id],
  );
  await clearRateLimits();
}
