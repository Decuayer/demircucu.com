import type { Profile } from "@prisma/client";

/** Account state rules shared by the guards, the proxy redirect and the admin screens. */
export type AccountFields = Pick<
  Profile,
  "bannedAt" | "bannedUntil" | "onboardingCompletedAt" | "usernameConfirmedAt" | "username"
>;

/** Banned now: a ban start, and no end or an end in the future. */
export function isBanned(profile: AccountFields, now: Date = new Date()): boolean {
  if (!profile.bannedAt) return false;
  return profile.bannedUntil === null || profile.bannedUntil.getTime() > now.getTime();
}

/** Onboarding is done when the required fields are filled and the username was confirmed. */
export function isOnboarded(profile: AccountFields): boolean {
  return (
    profile.onboardingCompletedAt !== null &&
    profile.usernameConfirmedAt !== null &&
    profile.username !== null
  );
}
