/**
 * Community phase 3b: onboarding and the profile settings against the real database. Profile
 * details and their audit records, the avatar (own images only), the public name shown on
 * comments, the onboarding requirement for comments and likes, the session actions and the
 * author's e-mail choice.
 */
import { auth, cache, supabaseAdmin } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const session = vi.hoisted(() => ({
  signOuts: [] as unknown[],
  refreshes: 0,
  signOutError: null as null | { code: string },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(() => ({
    auth: {
      signOut: vi.fn(async (options: unknown) => {
        session.signOuts.push(options);
        return { error: session.signOutError };
      }),
      refreshSession: vi.fn(async () => {
        session.refreshes++;
        return { data: {}, error: null };
      }),
    },
  })),
}));

const profileActions = await import("@/app/actions/profile");
const notificationActions = await import("@/app/actions/notifications");
const interactions = await import("@/app/actions/blog_interaction");
const onboarding = await import("@/app/actions/onboarding");
const { getPostEngagement } = await import("@/lib/data/interactions");
const { blogStatusEmailsEnabled, usernameCooldown } = await import("@/lib/users/profile");

const NEW_ID = "00000000-0000-4000-8000-000000000009";

const as = async (id: string | null) => {
  auth.current = id ? await prisma.profile.findUniqueOrThrow({ where: { id } }) : null;
};

async function avatarFile(ownerId: string, path: string) {
  return prisma.mediaFile.create({
    data: {
      name: "a.webp",
      type: "image/webp",
      size: 10,
      path,
      contentHash: path,
      scope: "USER",
      purpose: "AVATAR",
      ownerId,
      ownerKey: ownerId,
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  session.signOuts.length = 0;
  session.refreshes = 0;
  session.signOutError = null;
  supabaseAdmin.updates.length = 0;
  cache.revalidateTag.mockClear();
  cache.updateTag.mockClear();
  await as(SEED_USER_ID);
});

describe("profile details", () => {
  it("saves name, display preference and bio with one audit record", async () => {
    expect(
      await profileActions.updateProfileDetails({
        name: "  Test Kişi ",
        displayNamePreference: "USERNAME",
        bio: " Merhaba\u0007 ",
      }),
    ).toEqual({ success: true });
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    expect(user).toMatchObject({
      name: "Test Kişi",
      displayNamePreference: "USERNAME",
      bio: "Merhaba",
    });
    const record = await prisma.auditLog.findFirstOrThrow({
      where: { action: "user.profile_updated" },
    });
    expect(record).toMatchObject({ actorId: SEED_USER_ID, targetId: SEED_USER_ID });
    expect(Object.keys(record.changes ?? {})).toEqual(
      expect.arrayContaining(["name", "displayNamePreference", "bio"]),
    );
  });

  it("refuses a bio over 500 characters and an empty name, with field errors", async () => {
    expect(
      await profileActions.updateProfileDetails({
        name: "A",
        displayNamePreference: "FULL_NAME",
        bio: "x".repeat(501),
      }),
    ).toMatchObject({
      error: "invalidInput",
      fieldErrors: { bio: ["bioTooLong"] },
    });
    expect(
      await profileActions.updateProfileDetails({
        name: " ",
        displayNamePreference: "FULL_NAME",
        bio: "",
      }),
    ).toMatchObject({
      error: "invalidInput",
      fieldErrors: { name: expect.any(Array) },
    });
  });

  it("shows only the public name on comments and refreshes the cached comments on a change", async () => {
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    expect(await interactions.addComment({ postId: post.id, content: "Güzel yazı" })).toEqual({
      success: true,
    });
    cache.revalidateTag.mockClear();
    cache.updateTag.mockClear();

    await profileActions.updateProfileDetails({
      name: "Gizli Ad",
      displayNamePreference: "USERNAME",
      bio: "",
    });
    const tags = [...cache.updateTag.mock.calls, ...cache.revalidateTag.mock.calls].map(
      (call) => call[0],
    );
    expect(tags).toContain(`post-interactions:${post.id}`);

    const { comments } = await getPostEngagement(post.id);
    expect(comments[0]?.author).toEqual({ id: SEED_USER_ID, name: "@test.user", avatarUrl: null });
    expect(JSON.stringify(comments)).not.toContain("Gizli Ad");
  });

  it("does not refresh comment caches when only the bio changed", async () => {
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    await profileActions.updateProfileDetails({
      name: user.name ?? "",
      displayNamePreference: user.displayNamePreference,
      bio: "yeni",
    });
    expect(cache.updateTag).not.toHaveBeenCalled();
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });
});

describe("avatar", () => {
  it("uses only the user's own avatar images", async () => {
    const own = await avatarFile(SEED_USER_ID, `users/${SEED_USER_ID}/own.webp`);
    const other = await avatarFile(SEED_ADMIN_ID, `users/${SEED_ADMIN_ID}/other.webp`);
    expect(await profileActions.setAvatar(other.id)).toEqual({ error: "notFound" });
    expect(await profileActions.setAvatar(own.id)).toEqual({ success: true, path: own.path });
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } })).avatarPath,
    ).toBe(own.path);

    await as(SEED_USER_ID);
    expect(await profileActions.removeAvatar()).toEqual({ success: true });
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } })).avatarPath,
    ).toBeNull();
    // The file stays in the library for the unused-image cleanup.
    expect(await prisma.mediaFile.count({ where: { id: own.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "user.profile_updated" } })).toBe(2);
    // Nothing to remove: no record.
    await as(SEED_USER_ID);
    await profileActions.removeAvatar();
    expect(await prisma.auditLog.count({ where: { action: "user.profile_updated" } })).toBe(2);
  });

  it("refuses anonymous visitors", async () => {
    await as(null);
    expect(await profileActions.setAvatar("x")).toEqual({ error: "unauthenticated" });
    expect(await profileActions.removeAvatar()).toEqual({ error: "unauthenticated" });
    expect(await profileActions.updateProfileDetails({})).toEqual({ error: "unauthenticated" });
  });
});

describe("onboarding requirement", () => {
  beforeEach(async () => {
    await prisma.profile.create({
      data: { id: NEW_ID, email: "new@example.test", name: "Yeni Üye", username: "yeni.uye" },
    });
    await as(NEW_ID);
  });

  it("refuses comments and likes until onboarding is done", async () => {
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    expect(await interactions.addComment({ postId: post.id, content: "Merhaba" })).toEqual({
      error: "onboardingRequired",
    });
    expect(await interactions.toggleLike({ postId: post.id })).toEqual({
      error: "onboardingRequired",
    });

    expect(
      await onboarding.completeOnboarding({
        username: "yeni.uye",
        displayNamePreference: "FULL_NAME",
      }),
    ).toEqual({ success: true, username: "yeni.uye" });
    expect(supabaseAdmin.updates).toEqual([
      { id: NEW_ID, attributes: { app_metadata: { onboarded: true } } },
    ]);
    expect(session.refreshes).toBe(1);

    await as(NEW_ID);
    expect(await interactions.addComment({ postId: post.id, content: "Merhaba" })).toEqual({
      success: true,
    });
  });

  it("repairs a session token that missed the claim, only for finished profiles", async () => {
    expect(await profileActions.resumeOnboardedSession()).toEqual({ error: "onboardingRequired" });
    expect(supabaseAdmin.updates).toHaveLength(0);

    await as(SEED_USER_ID);
    expect(await profileActions.resumeOnboardedSession()).toEqual({ success: true });
    expect(supabaseAdmin.updates).toEqual([
      { id: SEED_USER_ID, attributes: { app_metadata: { onboarded: true } } },
    ]);
    expect(session.refreshes).toBe(1);
  });
});

describe("sessions and notification choice", () => {
  it("signs out the other sessions and records it", async () => {
    expect(await profileActions.signOutOtherSessions()).toEqual({ success: true });
    expect(session.signOuts).toEqual([{ scope: "others" }]);
    expect(
      await prisma.auditLog.count({
        where: { action: "auth.other_sessions_revoked", actorId: SEED_USER_ID },
      }),
    ).toBe(1);

    session.signOutError = { code: "session_not_found" };
    expect(await profileActions.signOutOtherSessions()).toEqual({ error: "unauthenticated" });
  });

  it("reads and stores the author's review e-mail choice", async () => {
    expect(await blogStatusEmailsEnabled(SEED_USER_ID)).toBe(true);
    await notificationActions.setBlogStatusEmails(false);
    expect(await blogStatusEmailsEnabled(SEED_USER_ID)).toBe(false);
    await notificationActions.setBlogStatusEmails(true);
    expect(await blogStatusEmailsEnabled(SEED_USER_ID)).toBe(true);
    expect(await prisma.notificationPreference.count()).toBe(0);
  });

  it("computes the username cooldown", async () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(await usernameCooldown({ usernameChangedAt: null }, now)).toEqual({
      cooldownDays: 30,
      availableFrom: null,
    });
    expect(
      await usernameCooldown({ usernameChangedAt: new Date("2026-12-01T00:00:00Z") }, now),
    ).toEqual({
      cooldownDays: 30,
      availableFrom: new Date("2026-12-31T00:00:00Z"),
    });
    expect(
      await usernameCooldown({ usernameChangedAt: new Date("2026-10-01T00:00:00Z") }, now),
    ).toMatchObject({
      availableFrom: null,
    });
  });
});
