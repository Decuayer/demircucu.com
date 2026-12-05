/**
 * Community phase 3c: what the author's screens and the public blog read. The editor's view of
 * a draft, a revision and a published post (owner only), the quota usage of "My posts", the
 * tour flag, and public posts carrying only the author's public name and the post's language.
 */
import { auth } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const actions = await import("@/app/actions/community-blog");
const profileActions = await import("@/app/actions/profile");
const { authorUsage, editorLimits, ownPostForEditing, selectableTags } =
  await import("@/lib/blog/author");
const { getPublishedPosts, getPublishedPostBySlug } = await import("@/lib/data/posts");

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const complete = { title: "İlk yazım", excerpt: "Kısa özet", content: doc("Merhaba dünya.") };

const as = async (id: string) => {
  auth.current = await prisma.profile.findUniqueOrThrow({ where: { id } });
};

async function draft(language = "TR") {
  const result = await actions.createCommunityDraft(language, complete);
  if (!("id" in result) || !result.id) throw new Error(JSON.stringify(result));
  return result.id;
}

/** Submits as the author, approves as the admin, returns to the author. */
async function publish(id: string) {
  expect(await actions.submitCommunityPost(id)).toEqual({ success: true });
  await as(SEED_ADMIN_ID);
  expect(await actions.reviewCommunityPost(id, "approve", "")).toEqual({ success: true });
  await as(SEED_USER_ID);
}

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  await as(SEED_USER_ID);
});

describe("the editor's view", () => {
  it("opens the author's draft, and nothing of anyone else", async () => {
    const id = await draft();
    const own = await ownPostForEditing(SEED_USER_ID, id);
    expect(own).toMatchObject({
      postId: id,
      language: "TR",
      postStatus: "DRAFT",
      target: { kind: "post", id, status: "DRAFT", editable: true },
      content: { title: "İlk yazım", excerpt: "Kısa özet", coverPath: null, tagIds: [] },
    });
    expect(own?.content.content).toEqual(complete.content);
    expect(await ownPostForEditing(SEED_ADMIN_ID, id)).toBeNull();
    const owner = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    expect(await ownPostForEditing(SEED_USER_ID, owner.id)).toBeNull();
  });

  it("is read-only while in review", async () => {
    const id = await draft();
    await actions.submitCommunityPost(id);
    expect((await ownPostForEditing(SEED_USER_ID, id))?.target).toMatchObject({
      kind: "post",
      status: "PENDING_REVIEW",
      editable: false,
    });
  });

  it("shows a published post read-only until a revision is started, then the revision", async () => {
    const id = await draft();
    await publish(id);
    expect(await ownPostForEditing(SEED_USER_ID, id)).toMatchObject({
      postStatus: "PUBLISHED",
      target: null,
    });

    const started = await actions.startPostRevision(id);
    expect(started).toMatchObject({ success: true });
    const revisionId = "revisionId" in started ? started.revisionId : "";
    expect(
      await actions.savePostRevision(revisionId, { ...complete, title: "Yeni başlık" }),
    ).toEqual({ success: true });
    expect(await ownPostForEditing(SEED_USER_ID, id)).toMatchObject({
      target: { kind: "revision", id: revisionId, number: 1, status: "DRAFT", editable: true },
      content: { title: "Yeni başlık" },
    });
  });
});

describe("My posts", () => {
  it("counts today's submissions, pending items and images against the limits", async () => {
    await actions.submitCommunityPost(await draft());
    const usage = await authorUsage(SEED_USER_ID);
    expect(usage).toMatchObject({
      postsToday: 1,
      revisionsToday: 0,
      pending: 1,
      limits: { dailyPostSubmissions: 3, dailyRevisionSubmissions: 10, maxPendingItems: 5 },
      images: { imagesToday: 0, storedBytes: 0 },
    });
  });

  it("gives the editor its limits and the selectable tags", async () => {
    expect(await editorLimits()).toEqual({
      titleMax: 120,
      excerptMax: 300,
      contentMax: 60_000,
      imageMax: 15,
      autosaveSeconds: 10,
    });
    await prisma.tag.create({ data: { slug: "gizli", name: "Gizli", hidden: true } });
    expect((await selectableTags()).map((tag) => tag.name)).not.toContain("Gizli");
  });

  it("marks the editor tour once", async () => {
    expect(await profileActions.completeEditorTour()).toEqual({ success: true });
    const first = (await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } }))
      .editorTourCompletedAt;
    expect(first).not.toBeNull();
    await as(SEED_USER_ID);
    await profileActions.completeEditorTour();
    expect(
      (await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } }))
        .editorTourCompletedAt,
    ).toEqual(first);
    auth.current = null;
    expect(await profileActions.completeEditorTour()).toEqual({ error: "unauthenticated" });
  });
});

describe("public posts", () => {
  it("carry the author's public name and language, never review fields", async () => {
    await prisma.profile.update({
      where: { id: SEED_USER_ID },
      data: { displayNamePreference: "USERNAME", name: "Gizli Ad" },
    });
    await as(SEED_USER_ID);
    const id = await draft("EN");
    await publish(id);
    await prisma.blogPost.update({ where: { id }, data: { reviewNote: "iç not" } });
    const post = (await getPublishedPosts()).find((item) => item.id === id);
    expect(post).toMatchObject({
      kind: "COMMUNITY",
      contentLanguage: "en",
      author: { username: "test.user", name: "@test.user", avatarUrl: null },
    });
    const json = JSON.stringify(post);
    expect(json).not.toContain("Gizli Ad");
    expect(json).not.toContain("iç not");
    expect(post).not.toHaveProperty("contentJson");
    expect(post).not.toHaveProperty("reviewedById");

    const owner = await getPublishedPostBySlug("hello-world");
    expect(owner).toMatchObject({ kind: "OWNER", author: null, contentLanguage: null });
  });

  it("shows a deleted author as no author", async () => {
    const id = await draft("TR");
    await publish(id);
    await prisma.blogPost.update({ where: { id }, data: { authorId: null } });
    expect((await getPublishedPosts()).find((item) => item.id === id)).toMatchObject({
      author: null,
      contentLanguage: "tr",
    });
  });
});

describe("other reads of the author's screens", () => {
  it("lists the review queue, the user's activity and their like", async () => {
    const { reviewQueue } = await import("@/lib/blog/community");
    const { getUserActivity } = await import("@/lib/data/profile");
    const { hasUserLikedPost } = await import("@/lib/data/interactions");
    const interactions = await import("@/app/actions/blog_interaction");

    const id = await draft();
    await actions.submitCommunityPost(id);
    const queue = await reviewQueue();
    expect(queue.posts.map((post) => post.id)).toEqual([id]);
    expect(queue.revisions).toEqual([]);

    const owner = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    await interactions.toggleLike({ postId: owner.id });
    await interactions.addComment({ postId: owner.id, content: "Güzel" });
    // The seed may already hold a like of this user: the list follows whatever the toggle left.
    const liked = await hasUserLikedPost(owner.id, SEED_USER_ID);
    const activity = await getUserActivity(SEED_USER_ID);
    expect(activity.likes.some((like) => like.post.slug === "hello-world")).toBe(liked);
    expect(activity.comments.map((comment) => comment.content)).toContain("Güzel");
    expect(await hasUserLikedPost(owner.id, SEED_ADMIN_ID)).toBe(false);
  });

  it("gives the editor pages their tags in the page language", async () => {
    await prisma.tag.create({
      data: { slug: "react", name: "React", nameTr: "React TR", nameEn: null },
    });
    const { writerData } = await import("@/components/community/writer-page");
    const data = await writerData("tr");
    expect(data.tags).toContainEqual({ id: expect.any(String), label: "React TR" });
    expect(data.limits.titleMax).toBe(120);
  });
});

describe("sitemap entries", () => {
  it("list a community post under its own language only", async () => {
    const id = await draft("EN");
    await publish(id);
    const { getPublishedPostSitemapEntries } = await import("@/lib/data/posts");
    const entries = await getPublishedPostSitemapEntries();
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { id } });
    expect(entries).toContainEqual({ slug: post.slug, locale: "en" });
    expect(entries).toContainEqual({ slug: "hello-world", locale: null });
  });
});
