import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { adminClient, clearRateLimits, sql } from "./supabase";

export const MEMBER_PASSWORD = "E2e-Member-Pass-1";

/**
 * A fresh confirmed account for one test. `onboarded` also writes the token claim the proxy
 * reads; without it the account behaves like a first social sign-in.
 */
export async function createMember(options: { onboarded: boolean }) {
  const email = `e2e-member-${randomUUID().slice(0, 8)}@example.test`;
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password: MEMBER_PASSWORD,
    email_confirm: true,
    user_metadata: { name: "E2E Member" },
    app_metadata: { onboarded: options.onboarded },
  });
  if (error || !data.user) throw error ?? new Error("could not create a member");
  const username = `member.${data.user.id.slice(0, 6)}`;
  await sql(
    options.onboarded
      ? `UPDATE public."Profile" SET username = $2, "usernameConfirmedAt" = now(), "onboardingCompletedAt" = now(), "emailVerifiedAt" = now() WHERE id = $1`
      : `UPDATE public."Profile" SET username = $2, "emailVerifiedAt" = now() WHERE id = $1`,
    [data.user.id, username],
  );
  return { id: data.user.id, email, username };
}

/** Signs in through the Turkish login form and waits for `next`. */
export async function signIn(
  page: Page,
  email: string,
  next: string,
  landing: RegExp = new RegExp(`${next}$`),
) {
  await clearRateLimits();
  await page.goto(`/tr/auth/login?next=${encodeURIComponent(next)}`);
  await page.locator("main").getByLabel("E-posta").fill(email);
  await page.locator("main").getByLabel("Şifre").fill(MEMBER_PASSWORD);
  await page.locator("main").getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL(landing);
}
