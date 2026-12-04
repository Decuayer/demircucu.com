import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from "./permissions";
import { isBanned, isOnboarded, type AccountFields } from "./account";

describe("role permissions", () => {
  it("gives ADMIN every permission and USER none", () => {
    for (const permission of PERMISSIONS) expect(hasPermission("ADMIN", permission)).toBe(true);
    expect(ROLE_PERMISSIONS.USER).toEqual([]);
  });

  it("limits MODERATOR to the admin area, blog review and comment moderation", () => {
    expect([...ROLE_PERMISSIONS.MODERATOR].sort()).toEqual(
      ["admin.access", "blog.review", "comments.moderate"].sort(),
    );
    for (const adminOnly of [
      "users.manage",
      "settings.manage",
      "content.manage",
      "media.manage",
      "audit.view",
      "notifications.manage",
      "messages.manage",
      "analytics.view",
    ] as const) {
      expect(hasPermission("MODERATOR", adminOnly)).toBe(false);
    }
  });
});

const account = (fields: Partial<AccountFields>): AccountFields => ({
  bannedAt: null,
  bannedUntil: null,
  onboardingCompletedAt: null,
  usernameConfirmedAt: null,
  username: null,
  ...fields,
});

describe("account state", () => {
  const now = new Date("2026-12-04T12:00:00Z");

  it("treats a ban without an end as permanent and a past end as lifted", () => {
    expect(isBanned(account({}), now)).toBe(false);
    expect(isBanned(account({ bannedAt: new Date("2026-12-01") }), now)).toBe(true);
    expect(
      isBanned(
        account({ bannedAt: new Date("2026-12-01"), bannedUntil: new Date("2026-12-05") }),
        now,
      ),
    ).toBe(true);
    expect(
      isBanned(
        account({ bannedAt: new Date("2026-12-01"), bannedUntil: new Date("2026-12-03") }),
        now,
      ),
    ).toBe(false);
  });

  it("requires finished onboarding and a confirmed username", () => {
    const done = { onboardingCompletedAt: now, usernameConfirmedAt: now, username: "ada" };
    expect(isOnboarded(account(done))).toBe(true);
    expect(isOnboarded(account({ ...done, usernameConfirmedAt: null }))).toBe(false);
    expect(isOnboarded(account({ ...done, onboardingCompletedAt: null }))).toBe(false);
  });
});
