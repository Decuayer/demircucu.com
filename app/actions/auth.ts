"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { redirect } from "@/i18n/navigation";
import { absoluteUrl } from "@/lib/env/app-url";
import { requireUser } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { authErrorCode } from "@/lib/auth/error-map";
import { isProviderEnabled, oauthProviderSchema, type OAuthProvider } from "@/lib/auth/providers";
import { safeNextPath } from "@/lib/auth/routes";
import {
  actorOf,
  ANONYMOUS_ACTOR,
  recordEvent,
  withAudit,
  type AuditActor,
} from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { clientIp, consumeAll, RATE_LIMITS } from "@/lib/rate-limit";
import { signalAdminLoginFailure } from "@/lib/notifications/signals";
import {
  fail,
  ok,
  toActionFailure,
  type ActionErrorCode,
  type ActionResult,
} from "@/lib/actions/result";
import {
  forgotPasswordSchema,
  localeSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  updateProfileSchema,
} from "@/lib/validation/auth";

/** Failed sign-ins take at least this long, which slows down online guessing. */
const FAILED_SIGN_IN_MIN_MS = 800;

async function supabase() {
  return createClient(await cookies());
}

function callbackUrl(locale: string, next: string): string {
  const params = new URLSearchParams({ next: `/${locale}${next}` });
  return absoluteUrl(`/${locale}/auth/callback?${params.toString()}`);
}

/** Audit actor of a user who just authenticated (the role is read once, for the record). */
async function actorForUser(id: string): Promise<AuditActor> {
  const profile = await prisma.profile.findUnique({
    where: { id },
    select: { id: true, role: true },
  });
  return profile ? actorOf(profile) : { id, type: "USER", role: null };
}

async function waitUntil(startedAt: number, minimumMs: number): Promise<void> {
  const remaining = minimumMs - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

/** The provider's sign-in page must be on our Supabase project; anything else is refused. */
function isSupabaseAuthorizeUrl(url: string | undefined): url is string {
  if (!url || !process.env.NEXT_PUBLIC_SUPABASE_URL) return false;
  try {
    return new URL(url).origin === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
  } catch {
    return false;
  }
}

export async function signUp(
  input: unknown,
  localeInput: unknown,
): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  try {
    const locale = localeSchema.parse(localeInput);
    const data = signUpSchema.parse(input);
    const ip = await clientIp();
    const limit = await consumeAll([[RATE_LIMITS.registerPerIp, ip]]);
    if (!limit.allowed) return fail("rateLimited");

    const client = await supabase();
    const { data: result, error } = await client.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        // Read by the auth.users trigger that creates the profile (role is always USER).
        data: { name: data.name },
        emailRedirectTo: callbackUrl(locale, "/auth/confirmed"),
      },
    });
    if (error) {
      const code = authErrorCode(error);
      // With e-mail confirmation on, Supabase does not report an existing address; keep it so.
      return fail(code === "userAlreadyExists" ? "serverError" : code);
    }

    // No e-mail address in the record: the id of a confirmed sign-up identifies the account.
    await recordEvent(
      result.user && result.session
        ? { id: result.user.id, type: "USER", role: "USER" }
        : ANONYMOUS_ACTOR,
      {
        action: "auth.sign_up",
        targetType: "user",
        targetId: result.session ? result.user?.id : null,
      },
      { sample: RATE_LIMITS.auditAuthFailure },
    );
    // With e-mail confirmation on, Supabase returns no session (also for an already registered
    // address, so the response does not reveal whether the account exists).
    return ok({ needsConfirmation: !result.session });
  } catch (error) {
    return toActionFailure(error, "signUp");
  }
}

export async function signIn(input: unknown): Promise<ActionResult> {
  const startedAt = Date.now();
  try {
    // Kept apart: only the e-mail address goes into the (hashed) rate limit keys.
    const { email, password } = signInSchema.parse(input);
    const ip = await clientIp();
    const limit = await consumeAll([
      [RATE_LIMITS.loginPerIp, ip],
      [RATE_LIMITS.loginPerAccountIp, `${email}|${ip}`],
      [RATE_LIMITS.loginPerAccount, email],
    ]);
    if (!limit.allowed) {
      await waitUntil(startedAt, FAILED_SIGN_IN_MIN_MS);
      return fail("rateLimited");
    }

    const client = await supabase();
    const { data: session, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      await recordEvent(
        ANONYMOUS_ACTOR,
        { action: "auth.login_failed", outcome: "FAILURE", reason: error.code ?? "unknown" },
        { sample: RATE_LIMITS.auditAuthFailure },
      );
      if (error.code === "invalid_credentials") await signalAdminLoginFailure(email);
      await waitUntil(startedAt, FAILED_SIGN_IN_MIN_MS);
      // Only reachable with the correct password, so it does not help account enumeration.
      if (error.code === "email_not_confirmed") return fail("emailNotConfirmed");
      if (error.code === "user_banned") return fail("banned");
      if (error.status === 429) return fail("rateLimited");
      // Every other failure looks the same: no hint whether the account exists.
      return fail("invalidCredentials");
    }
    // The actor is read from our database by the address, not from the sign-in response.
    const actor = await prisma.profile.findUnique({
      where: { email },
      select: { id: true, role: true },
    });
    await recordEvent(actor ? actorOf(actor) : ANONYMOUS_ACTOR, {
      action: "auth.login_succeeded",
      targetType: "user",
      targetId: actor?.id ?? null,
      metadata: { method: "password", hasSession: Boolean(session.session) },
    });
    return ok();
  } catch (error) {
    await waitUntil(startedAt, FAILED_SIGN_IN_MIN_MS);
    return toActionFailure(error, "signIn");
  }
}

export async function signOut(localeInput: unknown): Promise<void> {
  const parsed = localeSchema.safeParse(localeInput);
  const locale = parsed.success ? parsed.data : "tr";
  const user = await getCurrentUser();
  const client = await supabase();
  await client.auth.signOut();
  if (user) {
    await recordEvent(actorOf(user), {
      action: "auth.logout",
      targetType: "user",
      targetId: user.id,
    });
  }
  redirect({ href: "/", locale });
}

/** Always succeeds for valid input so the response never reveals whether an account exists. */
export async function requestPasswordReset(
  input: unknown,
  localeInput: unknown,
): Promise<ActionResult> {
  try {
    const locale = localeSchema.parse(localeInput);
    const { email } = forgotPasswordSchema.parse(input);
    const ip = await clientIp();
    const limit = await consumeAll([
      [RATE_LIMITS.passwordResetPerIp, ip],
      [RATE_LIMITS.passwordResetPerAccount, email],
    ]);
    if (!limit.allowed) return fail("rateLimited");

    const client = await supabase();
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: callbackUrl(locale, "/auth/reset-password"),
    });
    if (error && error.status === 429) return fail("rateLimited");
    if (error) console.error("[action:requestPasswordReset]", error.code ?? error.status);
    // The record holds no e-mail address: whether the account exists stays unknown here too.
    await recordEvent(
      ANONYMOUS_ACTOR,
      { action: "auth.password_reset_requested" },
      { sample: RATE_LIMITS.auditAuthFailure },
    );
    return ok();
  } catch (error) {
    return toActionFailure(error, "requestPasswordReset");
  }
}

export async function resendConfirmation(
  input: unknown,
  localeInput: unknown,
): Promise<ActionResult> {
  try {
    const locale = localeSchema.parse(localeInput);
    const { email } = forgotPasswordSchema.parse(input);
    const ip = await clientIp();
    const limit = await consumeAll([
      [RATE_LIMITS.passwordResetPerIp, ip],
      [RATE_LIMITS.passwordResetPerAccount, email],
    ]);
    if (!limit.allowed) return fail("rateLimited");

    const client = await supabase();
    const { error } = await client.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: callbackUrl(locale, "/auth/confirmed") },
    });
    if (error && error.status === 429) return fail("rateLimited");
    if (error) console.error("[action:resendConfirmation]", error.code ?? error.status);
    return ok();
  } catch (error) {
    return toActionFailure(error, "resendConfirmation");
  }
}

/**
 * Sets a new password for the signed-in user: from the reset page (recovery session created by
 * the auth callback) or from the profile page.
 */
export async function updatePassword(input: unknown): Promise<ActionResult> {
  try {
    const { password } = resetPasswordSchema.parse(input);
    const client = await supabase();
    const { data: userData } = await client.auth.getUser();
    if (!userData.user) return fail("unauthenticated");
    const { error } = await client.auth.updateUser({ password });
    if (error) return fail(authErrorCode(error));
    await recordEvent(await actorForUser(userData.user.id), {
      action: "auth.password_changed",
      targetType: "user",
      targetId: userData.user.id,
    });
    return ok();
  } catch (error) {
    return toActionFailure(error, "updatePassword");
  }
}

export async function updateProfile(input: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const { name } = updateProfileSchema.parse(input);
    await withAudit(actorOf(user), async (tx, audit) => {
      await tx.profile.update({ where: { id: user.id }, data: { name } });
      audit({
        action: "user.profile_updated",
        targetType: "user",
        targetId: user.id,
        changes: fieldChanges({ name: user.name }, { name }),
      });
    });
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateProfile");
  }
}

// --- SOCIAL SIGN-IN AND LINKED ACCOUNTS ------------------------------------------------------

async function oauthRefusal(provider: OAuthProvider): Promise<ActionErrorCode | null> {
  if (!isProviderEnabled(provider)) return "providerDisabled";
  const limit = await consumeAll([[RATE_LIMITS.oauthStartPerIp, await clientIp()]]);
  return limit.allowed ? null : "rateLimited";
}

/**
 * Starts a social sign-in (also the sign-up: the same flow creates the account). Returns the
 * provider page to send the browser to; the PKCE verifier is stored in a cookie by the Supabase
 * client. `next` is validated against the allow-list of same-site paths.
 */
export async function startOAuthSignIn(
  providerInput: unknown,
  localeInput: unknown,
  nextInput?: unknown,
): Promise<ActionResult<{ url: string }>> {
  try {
    const provider = oauthProviderSchema.parse(providerInput);
    const locale = localeSchema.parse(localeInput);
    const refused = await oauthRefusal(provider);
    if (refused) return fail(refused);

    const next = safeNextPath(typeof nextInput === "string" ? nextInput : null, locale);
    const redirectTo = absoluteUrl(
      `/${locale}/auth/callback?${new URLSearchParams({ next }).toString()}`,
    );
    const client = await supabase();
    const { data, error } = await client.auth.signInWithOAuth({
      provider,
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) return fail(authErrorCode(error));
    if (!isSupabaseAuthorizeUrl(data.url)) return fail("serverError");
    return ok({ url: data.url });
  } catch (error) {
    return toActionFailure(error, "startOAuthSignIn");
  }
}

/** Links another provider to the signed-in account (manual linking must be on in Supabase). */
export async function linkProvider(
  providerInput: unknown,
  localeInput: unknown,
): Promise<ActionResult<{ url: string }>> {
  try {
    const user = await requireUser();
    const provider = oauthProviderSchema.parse(providerInput);
    const locale = localeSchema.parse(localeInput);
    const refused = await oauthRefusal(provider);
    if (refused) return fail(refused);

    const client = await supabase();
    const { data, error } = await client.auth.linkIdentity({
      provider,
      options: { redirectTo: callbackUrl(locale, "/profile"), skipBrowserRedirect: true },
    });
    if (error) return fail(authErrorCode(error));
    if (!isSupabaseAuthorizeUrl(data.url)) return fail("serverError");
    await recordEvent(actorOf(user), {
      action: "auth.identity_link_started",
      targetType: "user",
      targetId: user.id,
      metadata: { provider },
    });
    return ok({ url: data.url });
  } catch (error) {
    return toActionFailure(error, "linkProvider");
  }
}

/** Removes a linked provider; the last way to sign in can never be removed. */
export async function unlinkProvider(providerInput: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const provider = oauthProviderSchema.parse(providerInput);
    const client = await supabase();
    const { data, error } = await client.auth.getUserIdentities();
    if (error) return fail(authErrorCode(error));
    const identities = data.identities;
    const identity = identities.find((item) => item.provider === provider);
    if (!identity) return fail("notFound");
    if (identities.length <= 1) return fail("lastIdentity");

    const { error: unlinkError } = await client.auth.unlinkIdentity(identity);
    if (unlinkError) return fail(authErrorCode(unlinkError));
    await recordEvent(actorOf(user), {
      action: "auth.identity_unlinked",
      targetType: "user",
      targetId: user.id,
      metadata: { provider },
    });
    // The auth trigger mirrors the remaining providers into Profile.authProviders.
    return ok();
  } catch (error) {
    return toActionFailure(error, "unlinkProvider");
  }
}
