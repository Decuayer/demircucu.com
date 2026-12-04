/**
 * Community phase 2b: social sign-in, linked accounts, onboarding, usernames, the availability
 * endpoint and the auth callback. Supabase Auth is replaced by a fake client; the database,
 * guards, rate limits and audit records are real.
 */
import { auth, headerValues, supabaseAdmin } from "../helpers/action-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const SUPABASE = "https://project.supabase.co";

const fake = vi.hoisted(() => ({
  identities: [] as { provider: string; identity_id: string }[],
  oauthUrl: "https://project.supabase.co/auth/v1/authorize?provider=google",
  oauthCalls: [] as { provider: string; options: { redirectTo: string } }[],
  unlinked: [] as string[],
  exchange: null as null | { user: { id: string; app_metadata: { provider?: string } } },
  user: null as null | { id: string; email: string; user_metadata: Record<string, unknown> },
  signIn: { error: null as null | { code: string; status: number }, userId: "" },
  updateError: null as null | { code: string; status: number },
  refreshError: null as null | { code: string; status: number },
  resendError: null as null | { code: string; status: number },
  signUpError: null as null | { code: string; status: number },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(() => ({
    auth: {
      signInWithOAuth: vi.fn(
        async (args: { provider: string; options: { redirectTo: string } }) => {
          fake.oauthCalls.push(args);
          return { data: { url: fake.oauthUrl }, error: null };
        },
      ),
      linkIdentity: vi.fn(async () => ({ data: { url: fake.oauthUrl }, error: null })),
      getUserIdentities: vi.fn(async () => ({
        data: { identities: fake.identities },
        error: null,
      })),
      unlinkIdentity: vi.fn(async (identity: { provider: string }) => {
        fake.unlinked.push(identity.provider);
        return { data: {}, error: null };
      }),
      exchangeCodeForSession: vi.fn(async () =>
        fake.exchange
          ? { data: { user: fake.exchange.user, session: {} }, error: null }
          : { data: { user: null, session: null }, error: { code: "bad_code_verifier" } },
      ),
      getUser: vi.fn(async () => ({ data: { user: fake.user }, error: null })),
      signInWithPassword: vi.fn(async () =>
        fake.signIn.error
          ? { data: { user: null, session: null }, error: fake.signIn.error }
          : { data: { user: { id: fake.signIn.userId }, session: {} }, error: null },
      ),
      refreshSession: vi.fn(async () => ({ data: {}, error: fake.refreshError })),
      resend: vi.fn(async () => ({ data: {}, error: fake.resendError })),
      updateUser: vi.fn(async () => ({ data: {}, error: fake.updateError })),
      signOut: vi.fn(async () => ({ error: null })),
      resetPasswordForEmail: vi.fn(async () => ({ data: {}, error: null })),
      signUp: vi.fn(async () => ({
        data: { user: { id: "signup-1" }, session: null },
        error: fake.signUpError,
      })),
    },
  })),
}));

const authActions = await import("@/app/actions/auth");
const onboarding = await import("@/app/actions/onboarding");
const usernames = await import("@/lib/users/service");
const { actorOf } = await import("@/lib/audit/record");
const availability = await import("@/app/api/username/availability/route");
const callback = await import("@/app/[locale]/auth/callback/route");
const { ensureProfile, nameFromMetadata } = await import("@/lib/auth/profile-repair");

const audits = (action: string) => prisma.auditLog.findMany({ where: { action } });
const asUser = async (id = SEED_USER_ID) => {
  auth.current = await prisma.profile.findUniqueOrThrow({ where: { id } });
};

let previousUrl: string | undefined;
beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE;
  vi.stubEnv("AUTH_GOOGLE_ENABLED", "true");
  vi.stubEnv("AUTH_LINKEDIN_ENABLED", "true");
  vi.stubEnv("AUTH_APPLE_ENABLED", "");
  headerValues.ip = "203.0.113.7";
  fake.identities = [];
  fake.oauthCalls = [];
  fake.unlinked = [];
  fake.oauthUrl = `${SUPABASE}/auth/v1/authorize?provider=google`;
  fake.exchange = null;
  fake.user = null;
  fake.signIn = { error: null, userId: SEED_USER_ID };
  fake.updateError = null;
  fake.refreshError = null;
  fake.resendError = null;
  fake.signUpError = null;
  supabaseAdmin.updates = [];
  auth.current = null;
});
afterEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  vi.unstubAllEnvs();
});

describe("social sign-in", () => {
  it("starts Google and LinkedIn with a validated callback and refuses Apple while it is off", async () => {
    const google = await authActions.startOAuthSignIn("google", "tr", "/tr/blog?x=1");
    expect(google).toEqual({ success: true, url: fake.oauthUrl });
    const redirectTo = new URL(fake.oauthCalls[0]!.options.redirectTo);
    expect(redirectTo.pathname).toBe("/tr/auth/callback");
    expect(redirectTo.searchParams.get("next")).toBe("/tr/blog?x=1");

    expect(await authActions.startOAuthSignIn("linkedin_oidc", "en")).toMatchObject({
      success: true,
    });
    expect(await authActions.startOAuthSignIn("apple", "tr")).toEqual({
      error: "providerDisabled",
    });
    expect(await authActions.startOAuthSignIn("github", "tr")).toMatchObject({
      error: "invalidInput",
    });
  });

  it("turns Apple on only through the server flag", async () => {
    vi.stubEnv("AUTH_APPLE_ENABLED", "true");
    expect(await authActions.startOAuthSignIn("apple", "tr")).toMatchObject({ success: true });
  });

  it("refuses Google and LinkedIn while their flags are off (the production default)", async () => {
    vi.stubEnv("AUTH_GOOGLE_ENABLED", "");
    vi.stubEnv("AUTH_LINKEDIN_ENABLED", "false");
    expect(await authActions.startOAuthSignIn("google", "tr")).toEqual({
      error: "providerDisabled",
    });
    expect(await authActions.startOAuthSignIn("linkedin_oidc", "tr")).toEqual({
      error: "providerDisabled",
    });
    await asUser();
    expect(await authActions.linkProvider("google", "tr")).toEqual({ error: "providerDisabled" });
  });

  it("never sends the browser outside our Supabase project and drops foreign next paths", async () => {
    await authActions.startOAuthSignIn("google", "tr", "//evil.test/steal");
    expect(new URL(fake.oauthCalls[0]!.options.redirectTo).searchParams.get("next")).toBe("/tr");

    fake.oauthUrl = "https://evil.test/authorize";
    expect(await authActions.startOAuthSignIn("google", "tr")).toEqual({ error: "serverError" });
  });

  it("is rate limited per IP", async () => {
    for (let i = 0; i < 20; i++) await authActions.startOAuthSignIn("google", "tr");
    expect(await authActions.startOAuthSignIn("google", "tr")).toEqual({ error: "rateLimited" });
  });
});

describe("linked accounts", () => {
  it("requires a signed-in user to link", async () => {
    expect(await authActions.linkProvider("google", "tr")).toEqual({ error: "unauthenticated" });
    await asUser();
    expect(await authActions.linkProvider("google", "tr")).toMatchObject({ success: true });
    expect(await audits("auth.identity_link_started")).toHaveLength(1);
  });

  it("never removes the last sign-in method", async () => {
    await asUser();
    fake.identities = [{ provider: "google", identity_id: "g1" }];
    expect(await authActions.unlinkProvider("google")).toEqual({ error: "lastIdentity" });
    expect(fake.unlinked).toEqual([]);

    fake.identities = [
      { provider: "email", identity_id: "e1" },
      { provider: "google", identity_id: "g1" },
    ];
    expect(await authActions.unlinkProvider("google")).toEqual({ success: true });
    expect(fake.unlinked).toEqual(["google"]);
    expect(await audits("auth.identity_unlinked")).toHaveLength(1);
    expect(await authActions.unlinkProvider("linkedin_oidc")).toEqual({ error: "notFound" });
  });
});

describe("password sign-in records", () => {
  it("records failures without the e-mail address and keeps one generic error", async () => {
    fake.signIn.error = { code: "invalid_credentials", status: 400 };
    expect(await authActions.signIn({ email: "who@example.test", password: "x" })).toEqual({
      error: "invalidCredentials",
    });
    const [record] = await audits("auth.login_failed");
    expect(record).toMatchObject({
      outcome: "FAILURE",
      actorId: null,
      reason: "invalid_credentials",
    });
    expect(JSON.stringify(record)).not.toContain("who@example.test");
  });

  it("records a success with the user's role", async () => {
    fake.signIn.userId = SEED_ADMIN_ID;
    expect(await authActions.signIn({ email: "admin@example.test", password: "x" })).toEqual({
      success: true,
    });
    const [record] = await audits("auth.login_succeeded");
    expect(record).toMatchObject({
      actorId: SEED_ADMIN_ID,
      actorRole: "ADMIN",
      actorType: "ADMIN",
    });
  });

  it("tells a banned account so, but only after the right password", async () => {
    fake.signIn.error = { code: "user_banned", status: 400 };
    expect(await authActions.signIn({ email: "u@example.test", password: "x" })).toEqual({
      error: "banned",
    });
  });
});

async function freshUser(id: string, name: string | null, role: "USER" | "ADMIN" = "USER") {
  return prisma.profile.create({ data: { id, email: `${id}@example.test`, name, role } });
}

describe("onboarding", () => {
  it("confirms the username without starting the cooldown and sets the session claim", async () => {
    auth.current = await freshUser("new-1", "Grace Hopper");
    const result = await onboarding.completeOnboarding({
      username: "Grace.Hopper",
      displayNamePreference: "USERNAME",
    });
    expect(result).toEqual({ success: true, username: "grace.hopper" });

    const profile = await prisma.profile.findUniqueOrThrow({ where: { id: "new-1" } });
    expect(profile).toMatchObject({
      username: "grace.hopper",
      displayNamePreference: "USERNAME",
      usernameChangedAt: null,
    });
    expect(profile.usernameConfirmedAt).toBeInstanceOf(Date);
    expect(profile.onboardingCompletedAt).toBeInstanceOf(Date);
    expect(supabaseAdmin.updates).toEqual([
      { id: "new-1", attributes: { app_metadata: { onboarded: true } } },
    ]);
    expect(await audits("auth.onboarding_completed")).toHaveLength(1);
  });

  it("requires a name when the provider sent none", async () => {
    auth.current = await freshUser("new-2", null);
    expect(
      await onboarding.completeOnboarding({
        username: "ada.l",
        displayNamePreference: "FULL_NAME",
      }),
    ).toMatchObject({ error: "invalidInput", fieldErrors: { name: ["required"] } });
    expect(
      await onboarding.completeOnboarding({
        username: "ada.l",
        name: "Ada Lovelace",
        displayNamePreference: "FULL_NAME",
      }),
    ).toMatchObject({ success: true });
  });

  it("rejects taken names in any case, reserved names and impersonation for users", async () => {
    await prisma.profile.update({ where: { id: SEED_USER_ID }, data: { username: "taken.name" } });
    auth.current = await freshUser("new-3", "X");
    const attempt = (username: string) =>
      onboarding.completeOnboarding({ username, displayNamePreference: "FULL_NAME" });
    expect(await attempt("Taken.Name")).toEqual({ error: "usernameTaken" });
    expect(await attempt("settings")).toMatchObject({
      error: "invalidInput",
      fieldErrors: { _: ["usernameReserved"] },
    });
    expect(await attempt("demircucu.official")).toMatchObject({ error: "invalidInput" });
  });

  it("lets the owner's admin account take a reserved name", async () => {
    auth.current = await freshUser("owner", "Demir Cücü", "ADMIN");
    expect(
      await onboarding.completeOnboarding({
        username: "demir.cucu",
        displayNamePreference: "FULL_NAME",
      }),
    ).toMatchObject({ success: true, username: "demir.cucu" });
  });

  it("gives a username to exactly one of two concurrent sign-ups", async () => {
    const a = await freshUser("race-a", "A");
    const b = await freshUser("race-b", "B");
    const [first, second] = await Promise.allSettled([
      usernames.completeOnboarding(a, {
        username: "same.name",
        displayNamePreference: "FULL_NAME",
      }),
      usernames.completeOnboarding(b, {
        username: "same.name",
        displayNamePreference: "FULL_NAME",
      }),
    ]);
    const outcomes = [first.status, second.status].sort();
    expect(outcomes).toEqual(["fulfilled", "rejected"]);
    const rejected = [first, second].find((r) => r.status === "rejected");
    expect(rejected?.status === "rejected" && rejected.reason).toMatchObject({
      code: "usernameTaken",
    });
  });

  it("keeps the database the source of truth when the claim update fails", async () => {
    auth.current = await freshUser("new-4", "Y");
    supabaseAdmin.failNext = true;
    expect(
      await onboarding.completeOnboarding({
        username: "y.user",
        displayNamePreference: "FULL_NAME",
      }),
    ).toMatchObject({ success: true });
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { id: "new-4" } })).onboardingCompletedAt,
    ).not.toBeNull();
  });
});

describe("username changes", () => {
  it("makes the first change free, then applies the cooldown; admins can skip it", async () => {
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    const t0 = new Date("2026-12-01T00:00:00Z");
    const first = await usernames.changeUsername(user, "first.change", actorOf(user), { now: t0 });
    expect(first.usernameChangedAt).toEqual(t0);

    const soon = new Date("2026-12-15T00:00:00Z");
    await expect(
      usernames.changeUsername(first, "second.change", actorOf(first), { now: soon }),
    ).rejects.toMatchObject({ code: "usernameCooldown" });

    const later = new Date("2027-01-01T00:00:00Z");
    const second = await usernames.changeUsername(first, "second.change", actorOf(first), {
      now: later,
    });
    expect(second.username).toBe("second.change");

    const admin = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_ADMIN_ID } });
    const forced = await usernames.changeUsername(second, "third.change", actorOf(admin), {
      now: new Date("2027-01-02T00:00:00Z"),
      bypassCooldown: true,
    });
    expect(forced.username).toBe("third.change");
    const records = await audits("user.username_changed");
    expect(records).toHaveLength(3);
    expect(records.at(-1)).toMatchObject({
      actorId: SEED_ADMIN_ID,
      metadata: { cooldownBypassed: true },
    });
  });

  it("keeps the same name without a record, refuses a taken one, and defaults the cooldown", async () => {
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    const same = await usernames.changeUsername(user, user.username ?? "", actorOf(user));
    expect(same).toBe(user);
    expect(await audits("user.username_changed")).toEqual([]);

    await prisma.profile.update({ where: { id: SEED_ADMIN_ID }, data: { username: "owner.name" } });
    await expect(usernames.changeUsername(user, "Owner.Name", actorOf(user))).rejects.toMatchObject(
      {
        code: "usernameTaken",
      },
    );

    // Without the settings row the cooldown falls back to 30 days.
    await prisma.platformSettings.deleteMany();
    const changed = await usernames.changeUsername(user, "one.change", actorOf(user), {
      now: new Date("2026-12-01T00:00:00Z"),
    });
    await expect(
      usernames.changeUsername(changed, "two.change", actorOf(changed), {
        now: new Date("2026-12-20T00:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "usernameCooldown" });
  });

  it("requires finished onboarding for the user's own change", async () => {
    auth.current = await freshUser("not-onboarded", "Z");
    expect(await onboarding.changeUsername({ username: "z.user" })).toEqual({
      error: "onboardingRequired",
    });
  });
});

describe("GET /api/username/availability", () => {
  const check = (username: string) =>
    availability.GET(
      new NextRequest(
        `https://site.test/api/username/availability?username=${encodeURIComponent(username)}`,
      ),
    );

  it("answers only whether a name can be taken", async () => {
    await prisma.profile.update({ where: { id: SEED_ADMIN_ID }, data: { username: "site.admin" } });
    await asUser();
    expect(await (await check("Free.Name")).json()).toEqual({
      available: true,
      username: "free.name",
    });
    expect(await (await check("SITE.ADMIN")).json()).toEqual({
      available: false,
      reason: "reserved",
    });
    expect(await (await check("a..b")).json()).toEqual({ available: false, reason: "invalid" });
    await prisma.profile.update({ where: { id: SEED_ADMIN_ID }, data: { username: "ada.l" } });
    const taken = await check("ada.l");
    expect(await taken.json()).toEqual({ available: false, reason: "taken" });
    expect(taken.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses anonymous visitors and limits the rate", async () => {
    expect((await check("x.y")).status).toBe(401);
    await asUser();
    for (let i = 0; i < 60; i++) await check(`name.${i}`);
    expect((await check("one.more")).status).toBe(429);
  });
});

describe("auth callback", () => {
  const callbackRequest = (query: string) =>
    callback.GET(new NextRequest(`https://site.test/tr/auth/callback?${query}`), {
      params: Promise.resolve({ locale: "tr" }),
    });

  it("sends a provider error to the login page and records it", async () => {
    const response = await callbackRequest("error=access_denied&error_code=user_cancelled");
    expect(response.headers.get("location")).toBe("https://site.test/tr/auth/login?error=callback");
    expect(await audits("auth.login_failed")).toHaveLength(1);
  });

  it("creates a missing profile on the first sign-in and keeps next on our site", async () => {
    fake.exchange = { user: { id: "oauth-1", app_metadata: { provider: "google" } } };
    fake.user = { id: "oauth-1", email: "g@example.test", user_metadata: { full_name: "Grace" } };
    const response = await callbackRequest(
      `code=abc&next=${encodeURIComponent("https://evil.test")}`,
    );
    expect(response.headers.get("location")).toBe("https://site.test/tr");
    expect(await prisma.profile.findUnique({ where: { id: "oauth-1" } })).toMatchObject({
      name: "Grace",
      role: "USER",
    });
    const [record] = await audits("auth.login_succeeded");
    expect(record).toMatchObject({ actorId: "oauth-1", metadata: { method: "google" } });

    // Idempotent: a second sign-in keeps the profile as it is.
    await prisma.profile.update({ where: { id: "oauth-1" }, data: { name: "Changed" } });
    await callbackRequest("code=abc");
    expect((await prisma.profile.findUniqueOrThrow({ where: { id: "oauth-1" } })).name).toBe(
      "Changed",
    );
  });

  it("refuses an expired code", async () => {
    const response = await callbackRequest("code=stale");
    expect(response.headers.get("location")).toContain("/tr/auth/login?error=callback");
  });
});

describe("account events", () => {
  it("records password changes and maps Supabase errors to translated codes", async () => {
    fake.user = { id: SEED_USER_ID, email: "user@example.test", user_metadata: {} };
    const input = { password: "New-password-1", confirmPassword: "New-password-1" };
    expect(await authActions.updatePassword(input)).toEqual({ success: true });
    expect(await audits("auth.password_changed")).toHaveLength(1);

    fake.updateError = { code: "same_password", status: 422 };
    expect(await authActions.updatePassword(input)).toEqual({ error: "samePassword" });
    fake.user = null;
    expect(await authActions.updatePassword(input)).toEqual({ error: "unauthenticated" });
  });

  it("records reset requests without the address and sign-ups without one either", async () => {
    expect(await authActions.requestPasswordReset({ email: "x@example.test" }, "tr")).toEqual({
      success: true,
    });
    const [reset] = await audits("auth.password_reset_requested");
    expect(JSON.stringify(reset)).not.toContain("x@example.test");

    const signUp = {
      name: "N",
      email: "n@example.test",
      password: "Strong-pass-1",
      confirmPassword: "Strong-pass-1",
    };
    expect(await authActions.signUp(signUp, "tr")).toEqual({
      success: true,
      needsConfirmation: true,
    });
    const [record] = await audits("auth.sign_up");
    expect(record).toMatchObject({ actorId: null, targetId: null });

    // An existing address is not revealed.
    fake.signUpError = { code: "user_already_exists", status: 422 };
    expect(await authActions.signUp(signUp, "tr")).toEqual({ error: "serverError" });
  });

  it("records profile changes and sign-out", async () => {
    await asUser();
    expect(await authActions.updateProfile({ name: "Renamed" })).toEqual({ success: true });
    const [change] = await audits("user.profile_updated");
    expect(change?.changes).toEqual({ name: { before: "Test User", after: "Renamed" } });

    auth.current = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    await expect(authActions.signOut("tr")).rejects.toThrow("NEXT_REDIRECT");
    expect(await audits("auth.logout")).toHaveLength(1);
  });
});

describe("profile repair", () => {
  it("takes the name like the auth trigger does", () => {
    expect(nameFromMetadata({ name: " ", full_name: "  Grace\u0007 Hopper " })).toBe(
      "Grace Hopper",
    );
    expect(nameFromMetadata({ name: "x".repeat(100) })).toHaveLength(80);
    expect(nameFromMetadata(undefined)).toBeNull();
  });

  it("does not take over a leftover profile holding the same e-mail", async () => {
    const result = await ensureProfile({
      id: "other-id",
      email: "user@example.test",
      user_metadata: {},
    });
    expect(result).toBeNull();
    expect(await prisma.profile.findUnique({ where: { id: "other-id" } })).toBeNull();
  });

  it("keeps a placeholder address for accounts without an e-mail", async () => {
    const profile = await ensureProfile({ id: "no-mail", email: undefined, user_metadata: {} });
    expect(profile?.email).toBe("no-mail@users.invalid");
  });
});

describe("availability of one's own name", () => {
  it("reports the viewer's own username as available", async () => {
    await prisma.profile.update({ where: { id: SEED_USER_ID }, data: { username: "mine.name" } });
    await asUser();
    const response = await availability.GET(
      new NextRequest("https://site.test/api/username/availability?username=mine.name"),
    );
    expect(await response.json()).toEqual({ available: true, username: "mine.name" });
    expect(
      (await availability.GET(new NextRequest("https://site.test/api/username/availability")))
        .status,
    ).toBe(400);
  });
});

describe("remaining account paths", () => {
  it("changes the username through the action once onboarding is done", async () => {
    await asUser();
    expect(await onboarding.changeUsername({ username: "Brand.New" })).toEqual({
      success: true,
      username: "brand.new",
    });
    expect(await onboarding.changeUsername({ username: "x" })).toMatchObject({
      error: "invalidInput",
    });
  });

  it("keeps onboarding successful when the session refresh fails", async () => {
    auth.current = await freshUser("refresh-fail", "R");
    fake.refreshError = { code: "session_not_found", status: 400 };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await onboarding.completeOnboarding({
        username: "r.user",
        displayNamePreference: "FULL_NAME",
      }),
    ).toMatchObject({ success: true });
    expect(log).toHaveBeenCalled();
  });

  it("reports a claim update that throws as not updated", async () => {
    supabaseAdmin.auth.admin.updateUserById.mockRejectedValueOnce(new TypeError("network"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await usernames.setOnboardedClaim("any", true)).toBe(false);
  });

  it("resends the confirmation e-mail and limits it", async () => {
    expect(await authActions.resendConfirmation({ email: "r@example.test" }, "tr")).toEqual({
      success: true,
    });
    fake.resendError = { code: "over_email_send_rate_limit", status: 429 };
    expect(await authActions.resendConfirmation({ email: "r@example.test" }, "tr")).toEqual({
      error: "rateLimited",
    });
    fake.resendError = null;
    for (let i = 0; i < 3; i++)
      await authActions.resendConfirmation({ email: "r@example.test" }, "tr");
    expect(await authActions.resendConfirmation({ email: "r@example.test" }, "tr")).toEqual({
      error: "rateLimited",
    });
  });
});
