// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@prisma/client";

const session = vi.hoisted(() => ({
  profile: null as Profile | null,
  confirmed: true,
  getCurrentUser: vi.fn(),
  getAuthUser: vi.fn(),
}));
const audit = vi.hoisted(() => ({ recordDenied: vi.fn(async () => {}) }));

vi.mock("./session", () => ({
  getCurrentUser: session.getCurrentUser,
  getAuthUser: session.getAuthUser,
}));
vi.mock("@/lib/audit/record", () => ({
  recordDenied: audit.recordDenied,
  actorOf: (p: Profile) => ({ id: p.id, type: "USER", role: p.role }),
  ANONYMOUS_ACTOR: { id: null, type: "ANONYMOUS", role: null },
}));
const navigation = vi.hoisted(() => ({
  redirect: vi.fn((target: { href: string }) => {
    throw new Error(`redirect:${target.href}`);
  }),
}));
vi.mock("@/i18n/navigation", () => navigation);

const { requirePermission, requirePermissionPage, requireUser, requireUserPage } =
  await import("./guards");

function profile(fields: Partial<Profile> = {}): Profile {
  const at = new Date("2026-01-01");
  return {
    id: "u1",
    email: "u@example.test",
    name: "U",
    avatar: null,
    username: "user.one",
    usernameConfirmedAt: at,
    usernameChangedAt: null,
    displayNamePreference: "FULL_NAME",
    bio: null,
    avatarPath: null,
    onboardingCompletedAt: at,
    editorTourCompletedAt: null,
    emailVerifiedAt: at,
    lastSignInAt: at,
    authProviders: ["email"],
    bannedAt: null,
    bannedUntil: null,
    banReason: null,
    bannedById: null,
    role: "USER",
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

beforeEach(() => {
  session.getCurrentUser.mockReset().mockImplementation(async () => session.profile);
  session.getAuthUser
    .mockReset()
    .mockImplementation(async () =>
      session.profile
        ? { id: session.profile.id, email_confirmed_at: session.confirmed ? "x" : null }
        : null,
    );
  session.confirmed = true;
  audit.recordDenied.mockClear();
});

describe("requireUser", () => {
  it("rejects anonymous visitors without an audit record", async () => {
    session.profile = null;
    await expect(requireUser()).rejects.toMatchObject({ code: "unauthenticated" });
    expect(audit.recordDenied).not.toHaveBeenCalled();
  });

  it("rejects a banned user on every call and records it, whatever the session token says", async () => {
    session.profile = profile({ bannedAt: new Date("2026-11-01"), banReason: "spam" });
    await expect(requireUser()).rejects.toMatchObject({ code: "banned" });
    expect(audit.recordDenied).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u1" }),
      expect.objectContaining({ reason: "banned" }),
    );
  });

  it("lets a user whose ban has ended through", async () => {
    session.profile = profile({
      bannedAt: new Date("2026-01-01"),
      bannedUntil: new Date("2026-02-01"),
      banReason: "spam",
    });
    await expect(requireUser()).resolves.toMatchObject({ id: "u1" });
  });

  it("checks onboarding and e-mail confirmation only when asked", async () => {
    session.profile = profile({ usernameConfirmedAt: null });
    await expect(requireUser()).resolves.toBeDefined();
    await expect(requireUser({ onboarded: true })).rejects.toMatchObject({
      code: "onboardingRequired",
    });

    session.profile = profile();
    session.confirmed = false;
    await expect(requireUser({ emailVerified: true })).rejects.toMatchObject({
      code: "emailNotVerified",
    });
  });

  it("reads the profile once per check (no extra queries)", async () => {
    session.profile = profile();
    await requireUser({ onboarded: true });
    expect(session.getCurrentUser).toHaveBeenCalledTimes(1);
    expect(session.getAuthUser).not.toHaveBeenCalled();
  });
});

describe("requirePermission", () => {
  it.each([
    ["USER", "comments.moderate", "forbidden"],
    ["MODERATOR", "comments.moderate", null],
    ["MODERATOR", "blog.review", null],
    ["MODERATOR", "users.manage", "forbidden"],
    ["MODERATOR", "settings.manage", "forbidden"],
    ["ADMIN", "users.manage", null],
  ] as const)("%s with %s -> %s", async (role, permission, failure) => {
    session.profile = profile({ role });
    const result = requirePermission(permission);
    if (failure) {
      await expect(result).rejects.toMatchObject({ code: failure });
      expect(audit.recordDenied).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ reason: failure, permission }),
      );
    } else {
      await expect(result).resolves.toMatchObject({ role });
    }
  });

  it("records anonymous attempts at privileged actions", async () => {
    session.profile = null;
    await expect(requirePermission("content.manage")).rejects.toMatchObject({
      code: "unauthenticated",
    });
    expect(audit.recordDenied).toHaveBeenCalledWith(
      expect.objectContaining({ type: "ANONYMOUS" }),
      expect.objectContaining({ permission: "content.manage" }),
    );
  });

  it("rejects a banned admin", async () => {
    session.profile = profile({ role: "ADMIN", bannedAt: new Date("2026-11-01"), banReason: "x" });
    await expect(requirePermission("content.manage")).rejects.toMatchObject({ code: "banned" });
  });
});

describe("page guards", () => {
  it("send anonymous visitors to the login page", async () => {
    session.profile = null;
    await expect(requireUserPage("tr")).rejects.toThrow("redirect:/auth/login");
    await expect(requirePermissionPage("tr", "admin.access")).rejects.toThrow(
      "redirect:/auth/login",
    );
  });

  it("send users without the permission, or banned, to the home page", async () => {
    session.profile = profile({ role: "USER" });
    await expect(requirePermissionPage("tr", "admin.access")).rejects.toThrow("redirect:/");
    session.profile = profile({ role: "ADMIN", bannedAt: new Date("2026-11-01"), banReason: "x" });
    await expect(requirePermissionPage("tr", "admin.access")).rejects.toThrow("redirect:/");
  });

  it("let permitted users through", async () => {
    session.profile = profile({ role: "MODERATOR" });
    await expect(requirePermissionPage("en", "admin.access")).resolves.toMatchObject({
      role: "MODERATOR",
    });
    await expect(requireUserPage("en")).resolves.toMatchObject({ id: "u1" });
  });
});
