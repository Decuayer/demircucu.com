/**
 * Community phase 2e: user management, comment and message search, bulk actions. Supabase Auth
 * is a fake (ban updates and deletions are recorded); the database, guards and audit are real.
 */
import { auth, supabaseAdmin } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it } from "vitest";
import type { Profile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const actions = await import("@/app/actions/admin-users");
const interactions = await import("@/app/actions/blog_interaction");
const adminData = await import("@/lib/data/admin");

const MOD_ID = "00000000-0000-4000-8000-000000000004";
const ADMIN2_ID = "00000000-0000-4000-8000-000000000005";

async function makeUser(id: string, fields: Partial<Profile> = {}) {
  return prisma.profile.create({
    data: { id, email: `${id}@example.test`, name: `Name ${id.slice(-1)}`, ...fields },
  });
}
const as = async (id: string | null) => {
  auth.current = id ? await prisma.profile.findUniqueOrThrow({ where: { id } }) : null;
};
const audits = (action: string) => prisma.auditLog.findMany({ where: { action } });

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  await makeUser(MOD_ID, { role: "MODERATOR" });
  supabaseAdmin.updates = [];
  supabaseAdmin.deleted = [];
  supabaseAdmin.failNext = false;
  await as(SEED_ADMIN_ID);
});

describe("authorization matrix", () => {
  const adminOnly: [string, () => Promise<unknown>][] = [
    ["banUser", () => actions.banUser(SEED_USER_ID, { until: null, reason: "spam spam" })],
    ["unbanUser", () => actions.unbanUser(SEED_USER_ID)],
    ["setUserRole", () => actions.setUserRole(SEED_USER_ID, "MODERATOR")],
    ["updateUserProfile", () => actions.updateUserProfile(SEED_USER_ID, { name: "X" })],
    ["deleteUserAccount", () => actions.deleteUserAccount(SEED_USER_ID, { posts: "anonymize" })],
    ["bulkManageMessages", () => actions.bulkManageMessages("markRead", { ids: ["c1"] })],
  ];

  it.each(adminOnly)(
    "%s is refused to anonymous visitors, users and moderators",
    async (_, run) => {
      for (const [id, code] of [
        [null, "unauthenticated"],
        [SEED_USER_ID, "forbidden"],
        [MOD_ID, "forbidden"],
      ] as const) {
        await as(id);
        expect(await run()).toEqual({ error: code });
      }
      expect(await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } })).toMatchObject(
        {
          bannedAt: null,
          role: "USER",
        },
      );
    },
  );

  it("lets moderators moderate comments but not read users", async () => {
    const comment = await prisma.comment.findFirstOrThrow();
    await as(MOD_ID);
    expect(await actions.bulkModerateComments("hide", { ids: [comment.id] })).toEqual({
      success: true,
      count: 1,
    });
    await expect(adminData.adminSearchComments({})).resolves.toMatchObject({ total: 1 });
    await expect(adminData.adminListUsers({})).rejects.toThrow("Insufficient permissions");
    await expect(adminData.adminSearchMessages({})).rejects.toThrow("Insufficient permissions");
    await as(SEED_USER_ID);
    expect(await actions.bulkModerateComments("hide", { ids: [comment.id] })).toEqual({
      error: "forbidden",
    });
  });
});

describe("bans", () => {
  it("bans until a time in the app and in Supabase Auth, and every guard refuses the user", async () => {
    const until = new Date(Date.now() + 48 * 3_600_000);
    expect(await actions.banUser(SEED_USER_ID, { until, reason: "Spam yorumlar" })).toEqual({
      success: true,
    });
    const banned = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    expect(banned).toMatchObject({ banReason: "Spam yorumlar", bannedById: SEED_ADMIN_ID });
    expect(banned.bannedUntil?.toISOString()).toBe(until.toISOString());
    expect(supabaseAdmin.updates).toEqual([
      { id: SEED_USER_ID, attributes: { ban_duration: "48h" } },
    ]);
    const [record] = await audits("user.banned");
    expect(record).toMatchObject({
      actorId: SEED_ADMIN_ID,
      targetId: SEED_USER_ID,
      reason: "Spam yorumlar",
    });

    // The session token is still valid; the guard reads the ban anyway.
    await as(SEED_USER_ID);
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    expect(await interactions.addComment({ postId: post.id, content: "Hâlâ buradayım" })).toEqual({
      error: "banned",
    });
    expect(await interactions.toggleLike({ postId: post.id })).toEqual({ error: "banned" });

    await as(SEED_ADMIN_ID);
    expect(await actions.unbanUser(SEED_USER_ID)).toEqual({ success: true });
    expect(supabaseAdmin.updates.at(-1)).toEqual({
      id: SEED_USER_ID,
      attributes: { ban_duration: "none" },
    });
    await as(SEED_USER_ID);
    expect(await interactions.toggleLike({ postId: post.id })).toMatchObject({ success: true });
  });

  it("bans permanently with a reason and refuses an end in the past", async () => {
    expect(await actions.banUser(SEED_USER_ID, { until: null, reason: "x" })).toMatchObject({
      error: "invalidInput",
    });
    expect(
      await actions.banUser(SEED_USER_ID, {
        until: new Date(Date.now() - 1000),
        reason: "Kural ihlali",
      }),
    ).toMatchObject({ error: "invalidInput" });
    expect(await actions.banUser(SEED_USER_ID, { until: null, reason: "Kural ihlali" })).toEqual({
      success: true,
    });
    expect(supabaseAdmin.updates.at(-1)?.attributes).toEqual({ ban_duration: "876000h" });
  });

  it("changes nothing when Supabase Auth refuses the ban", async () => {
    supabaseAdmin.auth.admin.updateUserById.mockResolvedValueOnce({
      data: { user: null },
      error: { code: "unexpected_failure", status: 500 },
    });
    expect(await actions.banUser(SEED_USER_ID, { until: null, reason: "Kural ihlali" })).toEqual({
      error: "authProviderFailed",
    });
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } })).bannedAt,
    ).toBeNull();
    expect(await audits("user.banned")).toEqual([]);
  });

  it("refuses a self-ban and banning the last active admin", async () => {
    expect(
      await actions.banUser(SEED_ADMIN_ID, { until: null, reason: "Deneme yapıyorum" }),
    ).toEqual({
      error: "selfBan",
    });
    await makeUser(ADMIN2_ID, { role: "ADMIN" });
    await as(ADMIN2_ID);
    expect(
      await actions.banUser(SEED_ADMIN_ID, { until: null, reason: "Deneme yapıyorum" }),
    ).toEqual({ success: true });
    // Now the second admin is the only active one.
    await prisma.profile.update({ where: { id: SEED_ADMIN_ID }, data: { role: "ADMIN" } });
    await as(ADMIN2_ID);
    expect(await actions.setUserRole(ADMIN2_ID, "USER")).toEqual({ error: "lastAdmin" });
  });
});

describe("roles and profiles", () => {
  it("promotes to moderator, which grants review rights at once, and protects the last admin", async () => {
    expect(await actions.setUserRole(SEED_USER_ID, "MODERATOR")).toEqual({ success: true });
    const [record] = await audits("user.role_changed");
    expect(record?.changes).toEqual({ role: { before: "USER", after: "MODERATOR" } });
    await as(SEED_USER_ID);
    const comment = await prisma.comment.findFirstOrThrow();
    expect(await actions.bulkModerateComments("hide", { ids: [comment.id] })).toMatchObject({
      success: true,
    });

    await as(SEED_ADMIN_ID);
    expect(await actions.setUserRole(SEED_ADMIN_ID, "USER")).toEqual({ error: "lastAdmin" });
    await makeUser(ADMIN2_ID, { role: "ADMIN" });
    expect(await actions.setUserRole(ADMIN2_ID, "USER")).toEqual({ success: true });
  });

  it("edits a profile, skips the username cooldown and removes the avatar", async () => {
    await prisma.profile.update({
      where: { id: SEED_USER_ID },
      data: { usernameChangedAt: new Date() },
    });
    expect(
      await actions.updateUserProfile(SEED_USER_ID, {
        name: "Yeni Ad",
        username: "Changed.Name",
        bio: "Merhaba",
        removeAvatar: true,
      }),
    ).toEqual({ success: true });
    expect(await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } })).toMatchObject({
      name: "Yeni Ad",
      username: "changed.name",
      bio: "Merhaba",
      avatarPath: null,
    });
    expect(await audits("user.username_changed")).toHaveLength(1);
    expect(await actions.updateUserProfile("nobody", { name: "X" })).toEqual({ error: "notFound" });
  });
});

describe("account deletion", () => {
  async function userWithContent() {
    const used = await prisma.mediaFile.create({
      data: {
        name: "u",
        type: "image/webp",
        size: 1,
        path: `user-content/${SEED_USER_ID}/used.webp`,
        scope: "USER",
        ownerId: SEED_USER_ID,
        ownerKey: SEED_USER_ID,
      },
    });
    const loose = await prisma.mediaFile.create({
      data: {
        name: "l",
        type: "image/webp",
        size: 1,
        path: `user-content/${SEED_USER_ID}/loose.webp`,
        scope: "USER",
        ownerId: SEED_USER_ID,
        ownerKey: SEED_USER_ID,
      },
    });
    const base = {
      kind: "COMMUNITY" as const,
      language: "TR" as const,
      authorId: SEED_USER_ID,
      titleTr: "t",
      excerptTr: "e",
      contentTr: "c",
    };
    const published = await prisma.blogPost.create({
      data: { ...base, slug: "pub-x", status: "PUBLISHED", coverPath: used.path },
    });
    const draftPost = await prisma.blogPost.create({ data: { ...base, slug: "draft-x" } });
    return { used, loose, published, draftPost };
  }

  it("anonymises: published posts stay without an author, drafts and unused images go", async () => {
    const { used, loose, published, draftPost } = await userWithContent();
    expect(await actions.deleteUserAccount(SEED_USER_ID, { posts: "anonymize" })).toEqual({
      success: true,
    });
    expect(supabaseAdmin.deleted).toEqual([SEED_USER_ID]);
    expect(await prisma.profile.findUnique({ where: { id: SEED_USER_ID } })).toBeNull();
    expect(await prisma.blogPost.findUniqueOrThrow({ where: { id: published.id } })).toMatchObject({
      authorId: null,
    });
    expect(await prisma.blogPost.findUnique({ where: { id: draftPost.id } })).toBeNull();
    expect(await prisma.mediaFile.findUniqueOrThrow({ where: { id: used.id } })).toMatchObject({
      ownerId: null,
      ownerKey: SEED_USER_ID,
    });
    expect(await prisma.mediaFile.findUnique({ where: { id: loose.id } })).toBeNull();
    const [record] = await audits("user.deleted");
    expect(record).toMatchObject({
      targetId: SEED_USER_ID,
      metadata: { posts: "anonymize", byOwner: false, removedFiles: 1 },
    });
  });

  it("removes: posts and images go too", async () => {
    const { used, published } = await userWithContent();
    expect(await actions.deleteUserAccount(SEED_USER_ID, { posts: "remove" })).toEqual({
      success: true,
    });
    expect(await prisma.blogPost.findUnique({ where: { id: published.id } })).toBeNull();
    expect(await prisma.mediaFile.findUnique({ where: { id: used.id } })).toBeNull();
  });

  it("lets users delete themselves, never the last admin", async () => {
    await as(SEED_USER_ID);
    expect(await actions.deleteOwnAccount({ posts: "anonymize" })).toEqual({ success: true });
    expect(supabaseAdmin.deleted).toEqual([SEED_USER_ID]);
    const [record] = await audits("user.deleted");
    expect(record).toMatchObject({ actorId: SEED_USER_ID, metadata: { byOwner: true } });

    await as(SEED_ADMIN_ID);
    expect(await actions.deleteOwnAccount({ posts: "anonymize" })).toEqual({ error: "lastAdmin" });
    await as(null);
    expect(await actions.deleteOwnAccount({ posts: "anonymize" })).toEqual({
      error: "unauthenticated",
    });
  });

  it("reports a failed Supabase deletion", async () => {
    supabaseAdmin.failNext = true;
    expect(await actions.deleteUserAccount(SEED_USER_ID, { posts: "anonymize" })).toEqual({
      error: "authProviderFailed",
    });
    expect(await prisma.profile.findUnique({ where: { id: SEED_USER_ID } })).not.toBeNull();
  });
});

describe("user list", () => {
  beforeEach(async () => {
    await makeUser("u-pct", {
      name: "Yüzde %50",
      username: "pct.user",
      emailVerifiedAt: new Date(),
      authProviders: ["google"],
    });
    await makeUser("u-under", {
      name: "Alt_çizgi",
      username: "under.user",
      emailVerifiedAt: new Date(),
    });
    await makeUser("u-banned", {
      name: "Banlı",
      bannedAt: new Date(),
      banReason: "x",
      emailVerifiedAt: new Date(),
    });
  });

  it("searches name, username and e-mail case-insensitively, with % and _ taken literally", async () => {
    expect((await adminData.adminListUsers({ q: "PCT.US" })).rows.map((u) => u.id)).toEqual([
      "u-pct",
    ]);
    expect((await adminData.adminListUsers({ q: "%" })).rows.map((u) => u.id)).toEqual(["u-pct"]);
    expect((await adminData.adminListUsers({ q: "_" })).rows.map((u) => u.id)).toEqual(["u-under"]);
    expect((await adminData.adminListUsers({ q: "u-banned@example" })).total).toBe(1);
  });

  it("filters by status, role and provider, sorts and pages", async () => {
    const ids = async (query: object) =>
      (await adminData.adminListUsers(query)).rows.map((u) => u.id).sort();
    expect(await ids({ status: "banned" })).toEqual(["u-banned"]);
    expect(await ids({ status: "unverified" })).toEqual([MOD_ID].sort());
    expect(await ids({ role: "MODERATOR" })).toEqual([MOD_ID]);
    expect(await ids({ provider: "google" })).toEqual(["u-pct"]);
    expect(await ids({ status: "onboardingIncomplete" })).toEqual(
      ["u-banned", "u-pct", "u-under", MOD_ID].sort(),
    );
    const firstPage = await adminData.adminListUsers({
      sort: "name",
      dir: "asc",
      pageSize: 5,
      page: 1,
    });
    expect(firstPage.total).toBe(6);
    expect(firstPage.rows).toHaveLength(5);
  });

  it("shows a user's detail with the audit timeline", async () => {
    await actions.setUserRole(SEED_USER_ID, "MODERATOR");
    const detail = await adminData.adminGetUser(SEED_USER_ID);
    expect(detail?.history.map((h) => h.action)).toContain("user.role_changed");
    expect(detail?.comments).toHaveLength(1);
    expect(await adminData.adminGetUser("nobody")).toBeNull();
  });
});

describe("comment and message search and bulk actions", () => {
  beforeEach(async () => {
    await prisma.contactMessage.createMany({
      data: [
        {
          id: "m1",
          name: "Ayşe",
          email: "ayse@example.test",
          subject: "Teklif",
          message: "İş birliği teklifi",
        },
        { id: "m2", name: "Bora", email: "bora@example.test", subject: null, message: "Merhaba" },
      ],
    });
  });

  it("searches comments by text or author and filters by status", async () => {
    expect((await adminData.adminSearchComments({ q: "harika" })).total).toBe(1);
    expect((await adminData.adminSearchComments({ q: "test user" })).total).toBe(1);
    expect((await adminData.adminSearchComments({ q: "%" })).total).toBe(0);
    expect((await adminData.adminSearchComments({ status: "hidden" })).total).toBe(0);
    const comment = await prisma.comment.findFirstOrThrow();
    await actions.bulkModerateComments("hide", { ids: [comment.id] });
    expect((await adminData.adminSearchComments({ status: "hidden" })).total).toBe(1);
    expect(await actions.bulkModerateComments("delete", { ids: [comment.id] })).toEqual({
      success: true,
      count: 1,
    });
    expect((await audits("comment.deleted"))[0]).toMatchObject({
      targetId: comment.id,
      metadata: { bulk: true },
    });
  });

  it("searches messages and applies bulk actions with one record per message, without personal data", async () => {
    expect((await adminData.adminSearchMessages({ q: "teklif" })).rows.map((m) => m.id)).toEqual([
      "m1",
    ]);
    expect((await adminData.adminSearchMessages({ q: "BORA@" })).rows.map((m) => m.id)).toEqual([
      "m2",
    ]);
    expect(await actions.bulkManageMessages("archive", { ids: ["m1", "m2"] })).toEqual({
      success: true,
      count: 2,
    });
    expect((await adminData.adminSearchMessages({ archived: "archived" })).total).toBe(2);
    expect(await actions.bulkManageMessages("markRead", { ids: ["m1"] })).toEqual({
      success: true,
      count: 1,
    });
    expect((await adminData.adminSearchMessages({ read: "unread" })).rows.map((m) => m.id)).toEqual(
      ["m2"],
    );
    expect(await actions.bulkManageMessages("delete", { ids: ["m1", "m2", "missing"] })).toEqual({
      success: true,
      count: 2,
    });
    const records = await prisma.auditLog.findMany({ where: { targetType: "contact_message" } });
    expect(records).toHaveLength(5);
    expect(JSON.stringify(records)).not.toContain("ayse@example.test");
    expect(await actions.bulkManageMessages("archive", { ids: [] })).toMatchObject({
      error: "invalidInput",
    });
  });
});

describe("remaining filters and paths", () => {
  it("filters users by active status and sign-up dates", async () => {
    await makeUser("u-old", { createdAt: new Date("2020-01-01T00:00:00Z") });
    await makeUser("u-gone", { bannedAt: new Date(), banReason: "x" });
    const active = (await adminData.adminListUsers({ status: "active" })).rows.map((u) => u.id);
    expect(active).toContain("u-old");
    expect(active).not.toContain("u-gone");
    const old = await adminData.adminListUsers({ from: "2019-01-01", to: "2021-01-01" });
    expect(old.rows.map((u) => u.id)).toEqual(["u-old"]);
    const recent = await adminData.adminListUsers({
      from: "2025-01-01",
      sort: "lastSignInAt",
      dir: "asc",
    });
    expect(recent.rows.map((u) => u.id)).not.toContain("u-old");
  });

  it("filters comments by post, author and dates, and shows hidden ones again", async () => {
    const comment = await prisma.comment.findFirstOrThrow();
    expect((await adminData.adminSearchComments({ postId: comment.postId })).total).toBe(1);
    expect((await adminData.adminSearchComments({ authorId: SEED_ADMIN_ID })).total).toBe(0);
    expect(
      (await adminData.adminSearchComments({ from: "2000-01-01", to: "2001-01-01" })).total,
    ).toBe(0);
    await actions.bulkModerateComments("hide", { ids: [comment.id] });
    expect(await actions.bulkModerateComments("show", { ids: [comment.id] })).toEqual({
      success: true,
      count: 1,
    });
    expect((await prisma.comment.findUniqueOrThrow({ where: { id: comment.id } })).hidden).toBe(
      false,
    );
    expect(await audits("comment.shown")).toHaveLength(1);
  });

  it("filters messages by dates and active ones, and marks them unread or unarchived", async () => {
    await prisma.contactMessage.create({
      data: { id: "m9", name: "C", email: "c@example.test", message: "Selam", read: true },
    });
    expect((await adminData.adminSearchMessages({ archived: "active" })).total).toBe(1);
    expect(
      (await adminData.adminSearchMessages({ from: "2000-01-01", to: "2001-01-01" })).total,
    ).toBe(0);
    expect(await actions.bulkManageMessages("markUnread", { ids: ["m9"] })).toEqual({
      success: true,
      count: 1,
    });
    await actions.bulkManageMessages("archive", { ids: ["m9"] });
    expect(await actions.bulkManageMessages("unarchive", { ids: ["m9"] })).toEqual({
      success: true,
      count: 1,
    });
    expect(await prisma.contactMessage.findUniqueOrThrow({ where: { id: "m9" } })).toMatchObject({
      read: false,
      archivedAt: null,
    });
  });

  it("writes no record for a profile save without changes", async () => {
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    expect(await actions.updateUserProfile(SEED_USER_ID, { name: user.name ?? "" })).toEqual({
      success: true,
    });
    expect(await audits("user.profile_updated")).toEqual([]);
  });

  it("removes revisions with the posts and supersedes open ones when anonymising", async () => {
    const base = {
      kind: "COMMUNITY" as const,
      language: "TR" as const,
      authorId: SEED_USER_ID,
      titleTr: "t",
      excerptTr: "e",
      contentTr: "c",
      status: "PUBLISHED" as const,
    };
    const post = await prisma.blogPost.create({ data: { ...base, slug: "rev-post" } });
    const revision = await prisma.blogPostRevision.create({
      data: {
        postId: post.id,
        number: 1,
        authorId: SEED_USER_ID,
        title: "t",
        excerpt: "e",
        contentJson: { type: "doc", content: [] },
        contentHtml: "",
      },
    });
    expect(await actions.deleteUserAccount(SEED_USER_ID, { posts: "anonymize" })).toEqual({
      success: true,
    });
    expect(
      await prisma.blogPostRevision.findUniqueOrThrow({ where: { id: revision.id } }),
    ).toMatchObject({ status: "SUPERSEDED", authorId: null });

    await makeUser("u-rm", {});
    const second = await prisma.blogPost.create({
      data: { ...base, authorId: "u-rm", slug: "rev-post-2" },
    });
    await prisma.blogPostRevision.create({
      data: {
        postId: second.id,
        number: 1,
        authorId: "u-rm",
        title: "t",
        excerpt: "e",
        contentJson: { type: "doc", content: [] },
        contentHtml: "",
      },
    });
    expect(await actions.deleteUserAccount("u-rm", { posts: "remove" })).toEqual({ success: true });
    expect(await prisma.blogPostRevision.count({ where: { postId: second.id } })).toBe(0);
  });
});
