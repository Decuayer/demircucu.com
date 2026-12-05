/**
 * Which messages go to the browser. Every page's HTML carries the messages of its client
 * provider, so the root layout sends only what public client components use; the admin,
 * account (profile, editor) and onboarding layouts provide the full set for their own pages.
 * lib/i18n/client-messages.test.ts checks that public client components use only these.
 */
export const PUBLIC_CLIENT_NAMESPACES = [
  "nav",
  "common",
  "theme",
  "errorPages",
  "errors",
  "validation",
  "auth",
  "blog",
  "contact",
  "experience",
  "projects",
  "skills",
  "tags",
  "editor",
  "uploader",
  "home",
  "about",
  "cv",
  "duration",
] as const;

/** The listed namespaces of a message tree. */
export function pickMessages(
  messages: Record<string, unknown>,
  namespaces: readonly string[],
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(messages).filter(([namespace]) => namespaces.includes(namespace)),
  );
}
