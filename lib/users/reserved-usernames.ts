/**
 * Usernames nobody can take: route segments, roles, system words and the site owner's names.
 * The single list for zod validation, the availability check and the backfill script.
 */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  // Roles and system words
  "admin",
  "administrator",
  "moderator",
  "mod",
  "root",
  "system",
  "support",
  "help",
  "staff",
  "owner",
  "official",
  "security",
  "abuse",
  "postmaster",
  "webmaster",
  "hostmaster",
  "noreply",
  "null",
  "undefined",
  "anonymous",
  "deleted",
  "user",
  "users",
  "me",
  // The site owner
  "demir",
  "demircucu",
  "demir.cucu",
  "demir_cucu",
  // Route segments (app/[locale]/*, app/api/*)
  "api",
  "auth",
  "login",
  "logout",
  "register",
  "signin",
  "signup",
  "callback",
  "onboarding",
  "profile",
  "settings",
  "account",
  "blog",
  "projects",
  "experience",
  "skills",
  "about",
  "contact",
  "privacy",
  "notifications",
  "audit",
  "media",
  "upload",
  "static",
  "assets",
  "www",
  "mail",
  "tr",
  "en",
]);

/** Words that may not appear as a part of a username ("admin.team", "support_desk"). */
const PROTECTED_WORDS: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "moderator",
  "mod",
  "support",
  "official",
  "staff",
  "system",
  "root",
  "security",
]);

/** The owner's name may not appear anywhere ("real.demircucu", "demircucu_official"). */
const PROTECTED_STEMS = ["demircucu"] as const;

/** Digits used as look-alike letters ("adm1n", "dem1rcucu"). */
const LOOKALIKES: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
};
const unleet = (value: string) => value.replace(/[013457]/g, (digit) => LOOKALIKES[digit] ?? digit);

/**
 * Impersonation check (G2): a part of the username (split at "." and "_") is a protected word,
 * or the whole name contains the owner's name, also with digits standing in for letters. Plain
 * words that only contain a protected word ("badminton") and other people called Demir
 * ("demir.yilmaz") are allowed.
 */
export function impersonatesProtectedName(username: string): boolean {
  const lower = username.toLowerCase();
  const parts = lower.split(/[._]/).filter(Boolean);
  if (parts.some((part) => PROTECTED_WORDS.has(unleet(part)))) return true;
  const joined = unleet(parts.join(""));
  return PROTECTED_STEMS.some((stem) => joined.includes(stem));
}

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.toLowerCase()) || impersonatesProtectedName(username);
}
