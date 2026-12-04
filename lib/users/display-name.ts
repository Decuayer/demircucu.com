import type { DisplayNamePreference } from "@prisma/client";

/**
 * The one place that decides how a user is named in public (G2): comments, blog authors, the
 * header menu, admin lists. Client-safe. With the USERNAME preference the full name is never
 * shown (and callers should not send it to the browser: see `publicAuthor`).
 */
export interface DisplayNameFields {
  name: string | null;
  username: string | null;
  displayNamePreference: DisplayNamePreference;
}

export function getPublicDisplayName(profile: DisplayNameFields): string | null {
  const name = profile.name?.trim() || null;
  const username = profile.username ? `@${profile.username}` : null;
  return profile.displayNamePreference === "USERNAME" ? (username ?? name) : (name ?? username);
}

/** Initial for an avatar fallback, from the public name only. */
export function displayInitial(displayName: string | null): string | null {
  const letter = displayName?.replace(/^@/, "").trim().charAt(0);
  return letter ? letter.toLocaleUpperCase("tr") : null;
}
