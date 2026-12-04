/**
 * Community phase 2d: the community post lifecycle against the real database. Flow from draft to
 * the public list, revisions that leave the live post alone until approved, ownership (IDOR),
 * roles, quotas under concurrency, content rules and audit records.
 */
import { auth } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it } from "vitest";
import type { Profile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const actions = await import("@/app/actions/community-blog");
const community = await import("@/lib/blog/community");
const posts = await import("@/lib/data/posts");

const SUPABASE = "https://project.supabase.co";
const OTHER_ID = "00000000-0000-4000-8000-000000000003";
const MOD_ID = "00000000-0000-4000-8000-000000000004";

const doc = (...paragraphs: string[]) => ({
  type: "doc",
  content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
});
const image = (path: string, alt = "") => ({ type: "image", attrs: { src: path, alt } });

const complete = { title: "İlk yazım", excerpt: "Kısa özet", content: doc("Merhaba dünya.") };

async function makeUser(id: string, role: Profile["role"] = "USER") {
  const at = new Date();
  return prisma.profile.create({
    data: {
      id,
      email: `${id}@example.test`,
      name: id,
      role,
      username: `user.${id.slice(-4)}`,
      usernameConfirmedAt: at,
      onboardingCompletedAt: at,
      emailVerifiedAt: at,
    },
  });
}
const as = async (id: string) => {
  auth.current = await prisma.profile.findUniqueOrThrow({ where: { id } });
};
const ownImage = (ownerId: string, name: string) =>
  prisma.mediaFile.create({
    data: {
      name,
      type: "image/webp",
      size: 10,
      path: `user-content/${ownerId}/${name}.webp`,
      scope: "USER",
      ownerId,
      ownerKey: ownerId,
    },
  });

async function draft(input: object = complete, language = "TR") {
  const result = await actions.createCommunityDraft(language, input);
  if (!("id" in result) || !result.id) throw new Error(`draft failed: ${JSON.stringify(result)}`);
  return result.id;
}

let previousUrl: string | undefined;
beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  await makeUser(OTHER_ID);
  await makeUser(MOD_ID, "MODERATOR");
  previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE;
  await as(SEED_USER_ID);
  return () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
  };
});

describe("lifecycle", () => {
  it("goes from draft to the public list only after approval", async () => {
    const id = await draft();
    expect((await posts.getPublishedPosts()).map((p) => p.id)).not.toContain(id);
    expect(await actions.submitCommunityPost(id)).toEqual({ success: true });

    await as(MOD_ID);
    expect(await actions.reviewCommunityPost(id, "approve")).toEqual({ success: true });
    const live = await prisma.blogPost.findUniqueOrThrow({ where: { id } });
    expect(live).toMatchObject({
      status: "PUBLISHED",
      published: true,
      kind: "COMMUNITY",
      language: "TR",
    });
    expect(live.publishedAt).toBeInstanceOf(Date);
    expect(live.contentTr).toBe("<p>Merhaba dünya.</p>");
    expect(live.titleEn).toBeNull();
    expect((await posts.getPublishedPosts()).map((p) => p.id)).toContain(id);
  });

  it("keeps the live post unchanged until a revision is approved", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "approve");

    await as(SEED_USER_ID);
    // A published post is not edited directly.
    expect(await actions.saveCommunityDraft(id, { ...complete, title: "x" })).toEqual({
      error: "notEditable",
    });
    const started = await actions.startPostRevision(id);
    if (!("revisionId" in started) || !started.revisionId) throw new Error("no revision");
    // Asking again returns the same open revision.
    expect(await actions.startPostRevision(id)).toEqual(started);
    await actions.savePostRevision(started.revisionId, {
      ...complete,
      title: "Yeni başlık",
      content: doc("Güncel metin."),
    });
    await actions.submitPostRevision(started.revisionId);
    expect((await prisma.blogPost.findUniqueOrThrow({ where: { id } })).titleTr).toBe("İlk yazım");

    await as(MOD_ID);
    expect(await actions.reviewPostRevision(started.revisionId, "approve")).toEqual({
      success: true,
    });
    const live = await prisma.blogPost.findUniqueOrThrow({ where: { id } });
    expect(live).toMatchObject({
      titleTr: "Yeni başlık",
      contentTr: "<p>Güncel metin.</p>",
      status: "PUBLISHED",
    });
    expect(
      (await prisma.blogPostRevision.findUniqueOrThrow({ where: { id: started.revisionId } }))
        .status,
    ).toBe("APPROVED");
  });

  it("asks for changes and rejects with a note, which the author sees, then allows resubmitting", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    expect(await actions.reviewCommunityPost(id, "requestChanges")).toEqual({
      error: "reasonRequired",
    });
    expect(await actions.reviewCommunityPost(id, "requestChanges", "Kaynak ekleyin")).toEqual({
      success: true,
    });
    const mine = await community.listOwnPosts(SEED_USER_ID);
    expect(mine[0]).toMatchObject({ status: "CHANGES_REQUESTED", reviewNote: "Kaynak ekleyin" });

    await as(SEED_USER_ID);
    expect(await actions.saveCommunityDraft(id, { ...complete, excerpt: "Kaynaklı özet" })).toEqual(
      { success: true },
    );
    expect(await actions.submitCommunityPost(id)).toEqual({ success: true });
    await as(MOD_ID);
    expect(await actions.reviewCommunityPost(id, "reject", "Konu dışı")).toEqual({ success: true });
    expect((await prisma.blogPost.findUniqueOrThrow({ where: { id } })).status).toBe("REJECTED");
  });

  it("lets the author withdraw before review and delete their own post", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    expect(await actions.withdrawCommunityPost(id)).toEqual({ success: true });
    expect((await prisma.blogPost.findUniqueOrThrow({ where: { id } })).status).toBe("DRAFT");
    expect(await actions.withdrawCommunityPost(id)).toEqual({ error: "invalidTransition" });
    expect(await actions.deleteCommunityPost(id)).toEqual({ success: true });
    expect(await prisma.blogPost.findUnique({ where: { id } })).toBeNull();
  });

  it("archives with a reason, supersedes open revisions, and only admins republish", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "approve");
    await as(SEED_USER_ID);
    const started = await actions.startPostRevision(id);
    if (!("revisionId" in started) || !started.revisionId) throw new Error("no revision");

    await as(MOD_ID);
    expect(await actions.reviewCommunityPost(id, "archive", "Telif şikayeti")).toEqual({
      success: true,
    });
    expect(
      (await prisma.blogPostRevision.findUniqueOrThrow({ where: { id: started.revisionId } }))
        .status,
    ).toBe("SUPERSEDED");
    expect((await posts.getPublishedPosts()).map((p) => p.id)).not.toContain(id);
    expect(await actions.reviewCommunityPost(id, "republish")).toEqual({ error: "forbidden" });
    await as(SEED_ADMIN_ID);
    expect(await actions.reviewCommunityPost(id, "republish")).toEqual({ success: true });
  });
});

describe("ownership and roles", () => {
  it("treats someone else's post and revision exactly like a missing one", async () => {
    const id = await draft();
    await as(OTHER_ID);
    for (const result of [
      await actions.saveCommunityDraft(id, complete),
      await actions.submitCommunityPost(id),
      await actions.withdrawCommunityPost(id),
      await actions.deleteCommunityPost(id),
      await actions.startPostRevision(id),
    ]) {
      expect(result).toEqual({ error: "notFound" });
    }

    await as(SEED_USER_ID);
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "approve");
    await as(SEED_USER_ID);
    const started = await actions.startPostRevision(id);
    if (!("revisionId" in started) || !started.revisionId) throw new Error("no revision");
    await as(OTHER_ID);
    expect(await actions.savePostRevision(started.revisionId, complete)).toEqual({
      error: "notFound",
    });
    expect(await actions.submitPostRevision(started.revisionId)).toEqual({ error: "notFound" });
    expect(await actions.withdrawPostRevision(started.revisionId)).toEqual({ error: "notFound" });
    expect((await prisma.blogPost.findUniqueOrThrow({ where: { id } })).titleTr).toBe("İlk yazım");
  });

  it("never treats the owner's own posts as community posts", async () => {
    const owner = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    await as(SEED_ADMIN_ID);
    expect(await actions.saveCommunityDraft(owner.id, complete)).toEqual({ error: "notFound" });
    await as(MOD_ID);
    expect(await actions.reviewCommunityPost(owner.id, "archive", "x")).toEqual({
      error: "notFound",
    });
  });

  it("refuses reviews to users and writing to users who are not ready", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    expect(await actions.reviewCommunityPost(id, "approve")).toEqual({ error: "forbidden" });

    auth.current = await prisma.profile.update({
      where: { id: OTHER_ID },
      data: { usernameConfirmedAt: null },
    });
    expect(await actions.createCommunityDraft("TR", complete)).toEqual({
      error: "onboardingRequired",
    });
    auth.current = await prisma.profile.update({
      where: { id: OTHER_ID },
      data: { usernameConfirmedAt: new Date(), bannedAt: new Date(), banReason: "spam" },
    });
    expect(await actions.createCommunityDraft("TR", complete)).toEqual({ error: "banned" });
  });
});

describe("content rules", () => {
  it("requires a complete post and alternative text for images before submitting", async () => {
    const empty = await draft({ title: "", excerpt: "" });
    expect(await actions.submitCommunityPost(empty)).toEqual({
      error: "incomplete",
      fieldErrors: { _: ["title", "excerpt", "content"] },
    });
    const file = await ownImage(SEED_USER_ID, "cat");
    const withImage = await draft({
      ...complete,
      content: { type: "doc", content: [image(file.path)] },
    });
    expect(await actions.submitCommunityPost(withImage)).toEqual({
      error: "incomplete",
      fieldErrors: { _: ["content"] },
    });
    await actions.saveCommunityDraft(withImage, {
      ...complete,
      content: { type: "doc", content: [doc("Metin").content[0], image(file.path)] },
    });
    expect(await actions.submitCommunityPost(withImage)).toEqual({ error: "missingAltText" });
  });

  it("accepts only the author's own images, existing tags and lengths within the limits", async () => {
    const mine = await ownImage(SEED_USER_ID, "mine");
    const theirs = await ownImage(OTHER_ID, "theirs");
    const adminFile = await prisma.mediaFile.create({
      data: { name: "a", type: "image/png", size: 1, path: "media-library/a.png" },
    });
    const withImages = (path: string) => ({
      ...complete,
      content: { type: "doc", content: [image(path, "alt")] },
    });
    expect(await actions.createCommunityDraft("TR", withImages(theirs.path))).toEqual({
      error: "imageNotOwned",
    });
    expect(await actions.createCommunityDraft("TR", withImages(adminFile.path))).toEqual({
      error: "imageNotOwned",
    });
    expect(
      await actions.createCommunityDraft("TR", { ...complete, coverPath: theirs.path }),
    ).toEqual({ error: "imageNotOwned" });
    expect(await actions.createCommunityDraft("TR", withImages(mine.path))).toMatchObject({
      success: true,
    });

    const hidden = await prisma.tag.create({
      data: { slug: "hidden-tag", name: "Hidden", hidden: true },
    });
    expect(await actions.createCommunityDraft("TR", { ...complete, tagIds: [hidden.id] })).toEqual({
      error: "unknownTag",
    });
    expect(
      await actions.createCommunityDraft("TR", { ...complete, tagIds: ["no-such-tag"] }),
    ).toEqual({ error: "unknownTag" });

    expect(
      await actions.createCommunityDraft("TR", { ...complete, title: "x".repeat(121) }),
    ).toEqual({
      error: "contentTooLong",
      fieldErrors: { _: ["title"] },
    });
    await prisma.platformSettings.update({ where: { id: "main" }, data: { maxImagesPerPost: 1 } });
    const two = {
      ...complete,
      content: { type: "doc", content: [image(mine.path, "a"), image(mine.path, "b")] },
    };
    expect(await actions.createCommunityDraft("TR", two)).toEqual({ error: "tooManyImages" });
  });

  it("limits autosave to one save per interval and keeps autosaves out of the audit log", async () => {
    const id = await draft();
    expect(await actions.saveCommunityDraft(id, { ...complete, autosave: true })).toEqual({
      success: true,
    });
    expect(await actions.saveCommunityDraft(id, { ...complete, autosave: true })).toEqual({
      error: "autosaveTooSoon",
    });
    expect(await prisma.auditLog.count({ where: { action: "blog_post.draft_saved" } })).toBe(0);
    expect(await actions.saveCommunityDraft(id, complete)).toEqual({ success: true });
    expect(await prisma.auditLog.count({ where: { action: "blog_post.draft_saved" } })).toBe(1);
  });

  it("writes a post in English when the author chooses English", async () => {
    const id = await draft(complete, "EN");
    const row = await prisma.blogPost.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ language: "EN", titleEn: "İlk yazım", titleTr: null });
    expect(row.slug).toMatch(/^ilk-yazim-[a-z0-9]{6}$/);
  });
});

describe("quotas", () => {
  it("never lets parallel submissions pass the daily limit", async () => {
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { dailyPostSubmissions: 3, maxPendingItems: 10 },
    });
    const ids = [];
    for (let i = 0; i < 6; i++) ids.push(await draft({ ...complete, title: `Yazı ${i}` }));
    const results = await Promise.all(ids.map((id) => actions.submitCommunityPost(id)));
    expect(results.filter((r) => "success" in r && r.success)).toHaveLength(3);
    expect(results.filter((r) => r.error === "dailyLimitReached")).toHaveLength(3);
    expect(await prisma.blogPost.count({ where: { status: "PENDING_REVIEW" } })).toBe(3);
  });

  it("limits posts and revisions waiting for review at once", async () => {
    await prisma.platformSettings.update({ where: { id: "main" }, data: { maxPendingItems: 1 } });
    const first = await draft();
    const second = await draft({ ...complete, title: "İkinci" });
    expect(await actions.submitCommunityPost(first)).toEqual({ success: true });
    expect(await actions.submitCommunityPost(second)).toEqual({ error: "pendingLimit" });
  });

  it("counts a resubmission after review as a revision, not a new post", async () => {
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { dailyPostSubmissions: 1 },
    });
    const id = await draft();
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "requestChanges", "Düzelt");
    await as(SEED_USER_ID);
    expect(await actions.submitCommunityPost(id)).toEqual({ success: true });
    const counters = await prisma.usageCounter.findMany({ orderBy: { metric: "asc" } });
    expect(counters.map((c) => [c.metric, c.value])).toEqual([
      ["POSTS_SUBMITTED", BigInt(1)],
      ["REVISIONS_SUBMITTED", BigInt(1)],
    ]);
  });
});

describe("revision approval and tags", () => {
  it("skips tags deleted since the revision was written and says so in the note", async () => {
    const keep = await prisma.tag.findUniqueOrThrow({ where: { slug: "python" } });
    const doomed = await prisma.tag.create({ data: { slug: "doomed", name: "Doomed" } });
    const id = await draft({ ...complete, tagIds: [keep.id] });
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "approve");
    await as(SEED_USER_ID);
    const started = await actions.startPostRevision(id);
    if (!("revisionId" in started) || !started.revisionId) throw new Error("no revision");
    await actions.savePostRevision(started.revisionId, {
      ...complete,
      tagIds: [keep.id, doomed.id],
    });
    await actions.submitPostRevision(started.revisionId);
    await prisma.tag.delete({ where: { id: doomed.id } });

    await as(MOD_ID);
    expect(await actions.reviewPostRevision(started.revisionId, "approve", "Teşekkürler")).toEqual({
      success: true,
    });
    const tags = await prisma.blogPostTag.findMany({ where: { blogPostId: id } });
    expect(tags.map((tag) => tag.tagId)).toEqual([keep.id]);
    const revision = await prisma.blogPostRevision.findUniqueOrThrow({
      where: { id: started.revisionId },
    });
    expect(revision.reviewNote).toContain("Teşekkürler");
    expect(revision.reviewNote).toContain("Skipped tags no longer available: 1");
  });

  it("records each step in the audit log", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    await as(MOD_ID);
    await actions.reviewCommunityPost(id, "approve");
    const actionsLogged = (
      await prisma.auditLog.findMany({ where: { targetId: id }, orderBy: { occurredAt: "asc" } })
    ).map((record) => record.action);
    expect(actionsLogged).toEqual([
      "blog_post.draft_created",
      "blog_post.submitted",
      "blog_post.approved",
    ]);
  });
});
