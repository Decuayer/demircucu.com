import "server-only";
import type { Profile } from "@prisma/client";
import { redirect } from "@/i18n/navigation";
import { actorOf, ANONYMOUS_ACTOR, recordDenied } from "@/lib/audit/record";
import { getAuthUser, getCurrentUser } from "./session";
import { AuthorizationError, type AuthFailure } from "./errors";
import { isBanned, isOnboarded } from "./account";
import { hasPermission, type Permission } from "./permissions";

/**
 * The security boundary for every server action, route handler and admin read. The proxy only
 * redirects for convenience; these checks run on every call and read the profile from the
 * database (one query per request, cached by `getCurrentUser`), so a ban, a role change or an
 * unfinished onboarding takes effect on the next call, whatever the session token still says.
 */
export interface UserRequirements {
  /** Onboarding finished and username confirmed (community actions). */
  onboarded?: boolean;
  /** Confirmed e-mail address, read from Supabase Auth (writing posts). */
  emailVerified?: boolean;
}

async function deny(
  code: AuthFailure,
  profile: Profile | null,
  details: { permission?: Permission; audit: boolean },
): Promise<never> {
  if (details.audit) {
    await recordDenied(profile ? actorOf(profile) : ANONYMOUS_ACTOR, {
      reason: code,
      permission: details.permission,
    });
  }
  throw new AuthorizationError(code);
}

async function check(
  requirements: UserRequirements,
  permission: Permission | null,
): Promise<Profile> {
  const audit = permission !== null;
  const profile = await getCurrentUser();
  if (!profile)
    return deny("unauthenticated", null, { permission: permission ?? undefined, audit });
  // A banned account is always recorded: it may still hold a valid session token.
  if (isBanned(profile)) {
    return deny("banned", profile, { permission: permission ?? undefined, audit: true });
  }
  if (permission && !hasPermission(profile.role, permission)) {
    return deny("forbidden", profile, { permission, audit });
  }
  if (requirements.emailVerified) {
    const authUser = await getAuthUser();
    if (!authUser?.email_confirmed_at) {
      return deny("emailNotVerified", profile, { permission: permission ?? undefined, audit });
    }
  }
  if (requirements.onboarded && !isOnboarded(profile)) {
    return deny("onboardingRequired", profile, { permission: permission ?? undefined, audit });
  }
  return profile;
}

/** Signed-in, not banned user with a profile (plus the optional requirements). */
export function requireUser(requirements: UserRequirements = {}): Promise<Profile> {
  return check(requirements, null);
}

/** `requireUser` plus a permission of the user's role (lib/auth/permissions.ts). */
export function requirePermission(
  permission: Permission,
  requirements: UserRequirements = {},
): Promise<Profile> {
  return check(requirements, permission);
}

/** Page variant of `requireUser`: anonymous visitors go to the login page. */
export async function requireUserPage(locale: string): Promise<Profile> {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/auth/login", locale });
  return user;
}

/** Page variant of `requirePermission`: anonymous visitors to login, others to the home page. */
export async function requirePermissionPage(
  locale: string,
  permission: Permission,
): Promise<Profile> {
  const user = await getCurrentUser();
  if (!user) return redirect({ href: "/auth/login", locale });
  if (isBanned(user) || !hasPermission(user.role, permission))
    return redirect({ href: "/", locale });
  return user;
}
