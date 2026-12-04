import { after, type NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import type { EmailOtpType } from "@supabase/supabase-js";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/routes";
import { ensureProfile } from "@/lib/auth/profile-repair";
import { importProviderAvatar, providerAvatarUrl } from "@/lib/media/user-media";
import { userMediaStore } from "@/lib/media/user-routes";
import { actorOf, ANONYMOUS_ACTOR, recordEvent } from "@/lib/audit/record";
import { RATE_LIMITS } from "@/lib/rate-limit/policies";
import { signalRegistered } from "@/lib/notifications/signals";

const OTP_TYPES: ReadonlySet<string> = new Set([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

/**
 * Landing point for every Supabase e-mail link and OAuth redirect.
 *
 * - `?token_hash=...&type=...` (recommended e-mail templates, works across devices): verifyOtp.
 * - `?code=...` (PKCE, default templates and OAuth): exchangeCodeForSession; needs the code
 *   verifier cookie, so it only works in the browser that started the flow.
 *
 * On success the session cookies are set, a profile the auth trigger could not create is created
 * (idempotent), and the visitor continues to `next` (validated, same site, under a locale).
 * Failures, including a provider's `?error=` answer, go to the login page with a generic message;
 * the provider's own message is never shown.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/[locale]/auth/callback">,
) {
  const { locale: rawLocale } = await params;
  const locale = hasLocale(routing.locales, rawLocale) ? rawLocale : routing.defaultLocale;
  const url = request.nextUrl;
  const next = safeNextPath(url.searchParams.get("next"), locale);
  const failure = NextResponse.redirect(
    new URL(`/${locale}/auth/login?error=callback`, url.origin),
  );

  const supabase = createClient(await cookies());
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const code = url.searchParams.get("code");
  const rejected = async (reason: string) => {
    await recordEvent(
      ANONYMOUS_ACTOR,
      { action: "auth.login_failed", outcome: "FAILURE", reason },
      { sample: RATE_LIMITS.auditAuthFailure },
    );
    return failure;
  };

  // Every path to a session goes through Supabase (verifyOtp or the PKCE code exchange); a
  // provider's `?error=` answer carries neither and only names the failure in the record.
  let method: string;
  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (error) return rejected(error.code ?? "otp");
    method = `email:${type}`;
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return rejected(error.code ?? "code");
    method = data.user?.app_metadata.provider ?? "oauth";
  } else {
    return rejected(url.searchParams.has("error") ? "provider_error" : "missing_code");
  }

  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const profile = await ensureProfile(data.user);
    // The provider's avatar is copied into our storage after the response (never linked to the
    // provider's URL); a failure never affects the sign-in.
    // A new account: the confirmation of an e-mail sign-up, or a social sign-in that just
    // created the profile.
    const fresh = profile !== null && Date.now() - profile.createdAt.getTime() < 15 * 60_000;
    if (
      method === "email:signup" ||
      method === "email:email" ||
      (fresh && !method.startsWith("email"))
    ) {
      after(() => signalRegistered(data.user.id, method));
    }
    const avatarUrl = providerAvatarUrl(data.user.user_metadata);
    if (profile && !profile.avatarPath && avatarUrl) {
      after(() => importProviderAvatar(profile, avatarUrl, { store: userMediaStore }));
    }
    await recordEvent(profile ? actorOf(profile) : { id: data.user.id, type: "USER", role: null }, {
      action: "auth.login_succeeded",
      targetType: "user",
      targetId: data.user.id,
      metadata: { method },
    });
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
