/**
 * Community phase 3d: the reads behind the admin screens. The audit log query (filters, actor
 * labels, pages), the review queue and the review of one post with its word diff, and the
 * staff member's own notification list.
 */
import { auth } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const { listAuditLog } = await import("@/lib/audit/query");
const { reviewDetail, reviewQueueView } = await import("@/lib/blog/review");
const adminData = await import("@/lib/data/admin");
const actions = await import("@/app/actions/community-blog");
const outbox = await import("@/lib/notifications/outbox");
const dispatch = await import("@/lib/notifications/dispatch");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const as = async (id: string) => {
  auth.current = await prisma.profile.findUniqueOrThrow({ where: { id } });
};

async function record(
  action: string,
  data: Partial<Parameters<typeof prisma.auditLog.create>[0]["data"]> = {},
) {
  return prisma.auditLog.create({
    data: { actorType: "ADMIN", actorId: SEED_ADMIN_ID, action, outcome: "SUCCESS", ...data },
  });
}

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  await as(SEED_USER_ID);
});

describe("audit log query", () => {
  it("filters by area, outcome, target and time, newest first, with actor labels", async () => {
    await record("user.banned", {
      targetType: "user",
      targetId: SEED_USER_ID,
      occurredAt: new Date("2026-12-01T10:00:00Z"),
    });
    await record("user.unbanned", {
      targetType: "user",
      targetId: SEED_USER_ID,
      occurredAt: new Date("2026-12-02T10:00:00Z"),
    });
    await record("blog_post.updated", { targetType: "blog_post", targetId: "p1" });
    await record("userXbanned", { outcome: "DENIED" });
    await record("blogXpost.updated");
    await record("auth.access_denied", {
      actorId: null,
      actorType: "ANONYMOUS",
      outcome: "DENIED",
    });

    const users = await listAuditLog({ area: "user." });
    expect(users.rows.map((row) => row.action)).toEqual(["user.unbanned", "user.banned"]);
    expect(users.rows[0]?.actorLabel).toBe("@site.admin");

    // "_" in an area is not a wildcard: "blog_post." does not match "blogXpost.".
    expect((await listAuditLog({ area: "blog_post." })).total).toBe(1);
    expect((await listAuditLog({ outcome: "DENIED" })).total).toBe(2);
    expect(
      (
        await listAuditLog({
          targetType: "user",
          targetId: SEED_USER_ID,
          from: new Date("2026-12-02T00:00:00Z"),
        })
      ).rows,
    ).toHaveLength(1);
    const anonymous = await listAuditLog({ action: "auth.access_denied" });
    expect(anonymous.rows[0]?.actorLabel).toBeNull();
    expect(await listAuditLog({ pageSize: 10, page: 2 })).toMatchObject({ rows: [], page: 2 });
    await expect(listAuditLog({ area: "user%" })).rejects.toThrow();
  });

  it("is for admins only", async () => {
    await as(SEED_USER_ID);
    await expect(adminData.adminListAudit({})).rejects.toThrow();
    await as(SEED_ADMIN_ID);
    await expect(adminData.adminListAudit({})).resolves.toMatchObject({ page: 1 });
  });
});

describe("review screens", () => {
  async function submitted(title: string, language = "TR") {
    const created = await actions.createCommunityDraft(language, {
      title,
      excerpt: "Özet",
      content: doc("Merhaba dünya."),
    });
    if (!("id" in created) || !created.id) throw new Error(JSON.stringify(created));
    expect(await actions.submitCommunityPost(created.id)).toEqual({ success: true });
    return created.id;
  }

  it("lists posts and revisions by kind, language and order", async () => {
    const first = await submitted("Birinci");
    await prisma.blogPost.update({
      where: { id: first },
      data: { submittedAt: new Date("2026-12-01T00:00:00Z") },
    });
    const second = await submitted("Second", "EN");
    expect((await reviewQueueView({})).map((item) => item.postId)).toEqual([first, second]);
    expect((await reviewQueueView({ dir: "desc" })).map((item) => item.postId)).toEqual([
      second,
      first,
    ]);
    expect((await reviewQueueView({ language: "EN" })).map((item) => item.title)).toEqual([
      "Second",
    ]);
    expect(await reviewQueueView({ kind: "revisions" })).toEqual([]);
    expect((await reviewQueueView({}))[0]).toMatchObject({
      kind: "post",
      language: "TR",
      author: "Test User",
      revisionNumber: null,
    });
  });

  it("shows a revision of a published post as a word diff", async () => {
    const id = await submitted("Eski başlık");
    await as(SEED_ADMIN_ID);
    await actions.reviewCommunityPost(id, "approve", "");
    await as(SEED_USER_ID);
    const started = await actions.startPostRevision(id);
    const revisionId = "revisionId" in started ? (started.revisionId ?? "") : "";
    await actions.savePostRevision(revisionId, {
      title: "Yeni başlık",
      excerpt: "Özet",
      content: doc("Merhaba güzel dünya."),
    });
    await actions.submitPostRevision(revisionId);

    expect((await reviewQueueView({ kind: "revisions" }))[0]).toMatchObject({
      kind: "revision",
      postId: id,
      revisionNumber: 1,
    });
    const detail = await reviewDetail(id);
    expect(detail?.post).toMatchObject({
      status: "PUBLISHED",
      title: "Eski başlık",
      language: "TR",
    });
    expect(detail?.revision).toMatchObject({
      number: 1,
      status: "PENDING_REVIEW",
      title: "Yeni başlık",
      coverChanged: false,
    });
    const added = detail?.revision?.diff.content
      .filter((part) => part.added)
      .map((part) => part.value.trim());
    expect(added).toContain("güzel");
    expect(
      detail?.revision?.diff.title.some((part) => part.removed && part.value.includes("Eski")),
    ).toBe(true);
    expect(detail?.revision?.diff.excerpt.every((part) => !part.added && !part.removed)).toBe(true);
  });

  it("finds no review for owner posts and missing ids", async () => {
    const owner = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    expect(await reviewDetail(owner.id)).toBeNull();
    expect(await reviewDetail("missing")).toBeNull();
  });
});

describe("the staff member's notifications", () => {
  it("lists the viewer's own, unread or all", async () => {
    await as(SEED_ADMIN_ID);
    const id = await outbox.emitStandalone("user.role_changed", {
      userId: "u1",
      role: "MODERATOR",
    });
    await dispatch.dispatchEvent(id, { channels: {} });
    const all = await adminData.adminMyNotifications(false, "tr");
    expect(all.items.map((item) => item.title)).toEqual(["Rol değişti: MODERATOR"]);
    await prisma.notification.updateMany({ data: { readAt: new Date() } });
    expect((await adminData.adminMyNotifications(true, "tr")).items).toEqual([]);
  });
});

describe("edge cases of the screens' reads", () => {
  it("handles English posts, deleted authors, broken documents and the posts-only queue", async () => {
    const created = await actions.createCommunityDraft("EN", {
      title: "English post",
      excerpt: "Summary",
      content: doc("Hello."),
    });
    const id = "id" in created ? (created.id ?? "") : "";
    await actions.submitCommunityPost(id);
    await prisma.blogPost.update({
      where: { id },
      data: { authorId: null, contentJson: { broken: true } },
    });

    const [item] = await reviewQueueView({ kind: "posts" });
    expect(item).toMatchObject({ postId: id, title: "English post", language: "EN", author: null });
    const detail = await reviewDetail(id);
    expect(detail?.post).toMatchObject({
      language: "EN",
      title: "English post",
      excerpt: "Summary",
      text: "",
      author: null,
    });
    expect(detail?.revision).toBeNull();

    const { ownPostForEditing, editorLimits } = await import("@/lib/blog/author");
    await prisma.blogPost.update({
      where: { id },
      data: { authorId: SEED_USER_ID, status: "ARCHIVED" },
    });
    expect(await ownPostForEditing(SEED_USER_ID, id)).toMatchObject({
      language: "EN",
      target: null,
      content: { title: "English post", content: { type: "doc", content: [] } },
    });
    await prisma.platformSettings.deleteMany();
    expect(await editorLimits()).toMatchObject({ titleMax: 120, autosaveSeconds: 10 });
  });

  it("filters the audit log by actor and end time and labels actors without a username", async () => {
    await prisma.profile.update({ where: { id: SEED_ADMIN_ID }, data: { username: null } });
    await record("user.banned", { occurredAt: new Date("2026-12-01T10:00:00Z") });
    await record("user.banned", {
      actorId: SEED_USER_ID,
      occurredAt: new Date("2026-12-03T10:00:00Z"),
    });
    const byAdmin = await listAuditLog({
      actorId: SEED_ADMIN_ID,
      to: new Date("2026-12-02T00:00:00Z"),
    });
    expect(byAdmin.rows).toHaveLength(1);
    expect(byAdmin.rows[0]?.actorLabel).toBe("admin@example.test");
    await record("user.banned", { actorId: "deleted-user" });
    expect((await listAuditLog({ actorId: "deleted-user" })).rows[0]?.actorLabel).toBeNull();
  });
});
