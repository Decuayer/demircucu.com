import "server-only";
import type { BlogPost, BlogPostRevision, ContentLanguage, Prisma, Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/auth/permissions";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { invalidate } from "@/lib/cache/tags";
import { clearMediaUsage, syncMediaUsage } from "@/lib/media/usage";
import { chargeDaily, lockUserQuota, readLimits } from "@/lib/quota/service";
import { BlogError, BlogNotFound } from "./errors";
import { emitEvent } from "@/lib/notifications/outbox";
import { dispatchAfterResponse } from "@/lib/notifications/dispatch";

export { BlogNotFound };
import { communitySlug } from "./slug";
import {
  AUTHOR_EDITABLE,
  AUTHOR_EDITABLE_REVISION,
  OPEN_REVISION,
  postTransition,
  revisionTransition,
  type PostAction,
  type RevisionAction,
} from "./status";
import {
  documentImages,
  documentSchema,
  documentText,
  renderDocument,
  type CommunityDocument,
} from "./content";

/**
 * Community posts (G3): the author's drafts, submissions and revisions, and the review. Every
 * operation locks the post row (`FOR UPDATE`), so two requests cannot change one post at the
 * same time, and checks ownership: someone else's post looks exactly like a missing one.
 * Quotas run under the author's advisory lock (lib/quota/service.ts).
 */

type Tx = Prisma.TransactionClient;
type Author = Pick<Profile, "id" | "role">;

const MAX_TAGS = 10;
const EMPTY_DOCUMENT: CommunityDocument = { type: "doc", content: [] };

export const draftSchema = z.object({
  title: z.string().trim().max(500).default(""),
  excerpt: z.string().trim().max(2000).default(""),
  content: z.unknown().optional(),
  coverPath: z.string().max(512).nullable().optional(),
  tagIds: z.array(z.string().max(64)).max(50).default([]),
  /** Autosave: rate limited, not recorded in the audit log. */
  autosave: z.boolean().default(false),
});
export type DraftInput = z.input<typeof draftSchema>;

const languageSchema = z.enum(["TR", "EN"]);

// --- helpers ---------------------------------------------------------------------------------

async function lockPost(tx: Tx, id: string): Promise<BlogPost | null> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "BlogPost" WHERE id = ${id} FOR UPDATE`;
  if (locked.length === 0) return null;
  return tx.blogPost.findUnique({ where: { id } });
}

/** The author's own community post, or not found (never "forbidden": no hint it exists). */
async function ownPost(tx: Tx, author: Author, id: string): Promise<BlogPost> {
  const post = await lockPost(tx, id);
  if (!post || post.kind !== "COMMUNITY" || post.authorId !== author.id) {
    throw new BlogNotFound();
  }
  return post;
}

/** A community post for a reviewer. */
async function reviewablePost(tx: Tx, id: string): Promise<BlogPost> {
  const post = await lockPost(tx, id);
  if (!post || post.kind !== "COMMUNITY") throw new BlogNotFound();
  return post;
}

function transition(action: PostAction, post: BlogPost) {
  const to = postTransition(action, post.status);
  if (!to) throw new BlogError("invalidTransition");
  return to;
}

function revisionStep(action: RevisionAction, revision: BlogPostRevision) {
  const to = revisionTransition(action, revision.status);
  if (!to) throw new BlogError("invalidTransition");
  return to;
}

const titleColumn = (language: ContentLanguage) => (language === "TR" ? "titleTr" : "titleEn");
const excerptColumn = (language: ContentLanguage) =>
  language === "TR" ? "excerptTr" : "excerptEn";
const contentColumn = (language: ContentLanguage) =>
  language === "TR" ? "contentTr" : "contentEn";

interface ValidatedDraft {
  title: string;
  excerpt: string;
  document: CommunityDocument;
  html: string;
  coverPath: string | null;
  tagIds: string[];
  imagePaths: string[];
}

/**
 * Validates a draft against the limits: lengths, images (the author's own, at most the limit),
 * cover (own image), tags (existing, visible ones only: users never create tags).
 */
async function validateDraft(
  tx: Tx,
  ownerId: string,
  input: z.output<typeof draftSchema>,
  current: { document: CommunityDocument },
): Promise<ValidatedDraft> {
  const limits = await tx.platformSettings.findUnique({ where: { id: "main" } });
  const titleMax = limits?.titleMaxLength ?? 120;
  const excerptMax = limits?.excerptMaxLength ?? 300;
  const contentMax = limits?.contentMaxChars ?? 60_000;
  const imageMax = limits?.maxImagesPerPost ?? 15;

  const fields: string[] = [];
  if (input.title.length > titleMax) fields.push("title");
  if (input.excerpt.length > excerptMax) fields.push("excerpt");
  if (fields.length) throw new BlogError("contentTooLong", fields);

  const document =
    input.content === undefined ? current.document : documentSchema.parse(input.content);
  if (documentText(document).length > contentMax)
    throw new BlogError("contentTooLong", ["content"]);

  const images = documentImages(document);
  if (images.length > imageMax) throw new BlogError("tooManyImages");
  const paths = [
    ...new Set([
      ...images.map((image) => image.path),
      ...(input.coverPath ? [input.coverPath] : []),
    ]),
  ];
  if (paths.length > 0) {
    const owned = await tx.mediaFile.count({
      where: { path: { in: paths }, ownerKey: ownerId, scope: "USER", purpose: "CONTENT" },
    });
    if (owned !== paths.length) throw new BlogError("imageNotOwned");
  }

  const tagIds = [...new Set(input.tagIds)];
  if (tagIds.length > MAX_TAGS) throw new BlogError("unknownTag");
  if (tagIds.length > 0) {
    const known = await tx.tag.count({ where: { id: { in: tagIds }, hidden: false } });
    if (known !== tagIds.length) throw new BlogError("unknownTag");
  }

  return {
    title: input.title,
    excerpt: input.excerpt,
    document,
    html: renderDocument(document),
    coverPath: input.coverPath ?? null,
    tagIds,
    imagePaths: images.map((image) => image.path),
  };
}

function storedDocument(value: Prisma.JsonValue | null): CommunityDocument {
  const parsed = documentSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY_DOCUMENT;
}

async function replaceTags(tx: Tx, postId: string, tagIds: string[]): Promise<void> {
  await tx.blogPostTag.deleteMany({ where: { blogPostId: postId } });
  if (tagIds.length > 0) {
    await tx.blogPostTag.createMany({
      data: tagIds.map((tagId) => ({ blogPostId: postId, tagId, source: "MANUAL" as const })),
    });
  }
}

/** Ready for review: title, excerpt and text present; every image described for screen readers. */
function checkComplete(title: string, excerpt: string, document: CommunityDocument): void {
  const missing: string[] = [];
  if (!title.trim()) missing.push("title");
  if (!excerpt.trim()) missing.push("excerpt");
  if (!documentText(document).trim()) missing.push("content");
  if (missing.length) throw new BlogError("incomplete", missing);
  if (documentImages(document).some((image) => !image.alt)) throw new BlogError("missingAltText");
}

/** Posts and revisions of the author waiting for review. */
async function pendingItems(tx: Tx, authorId: string): Promise<number> {
  const [posts, revisions] = await Promise.all([
    tx.blogPost.count({ where: { authorId, status: "PENDING_REVIEW" } }),
    tx.blogPostRevision.count({ where: { authorId, status: "PENDING_REVIEW" } }),
  ]);
  return posts + revisions;
}

function invalidatePublic(slug: string) {
  invalidate({ entity: "post", slug });
}

// --- author: drafts --------------------------------------------------------------------------

export async function createDraft(author: Author, languageInput: unknown, input: DraftInput) {
  const language = languageSchema.parse(languageInput);
  const data = draftSchema.parse(input);
  return withAudit(actorOf(author), async (tx, audit) => {
    const draft = await validateDraft(tx, author.id, data, { document: EMPTY_DOCUMENT });
    const post = await tx.blogPost.create({
      data: {
        kind: "COMMUNITY",
        language,
        status: "DRAFT",
        slug: communitySlug(draft.title),
        authorId: author.id,
        [titleColumn(language)]: draft.title,
        [excerptColumn(language)]: draft.excerpt,
        [contentColumn(language)]: draft.html,
        contentJson: draft.document,
        coverPath: draft.coverPath,
        lastAutosavedAt: data.autosave ? new Date() : null,
      },
    });
    await replaceTags(tx, post.id, draft.tagIds);
    await syncMediaUsage(tx, "BLOG_POST", post.id, { required: { content: draft.imagePaths } });
    audit({
      action: "blog_post.draft_created",
      targetType: "blog_post",
      targetId: post.id,
      metadata: { language },
    });
    return post;
  });
}

/**
 * Saves the author's draft (DRAFT, CHANGES_REQUESTED or REJECTED). A published post is edited
 * through a revision instead (`startRevision`).
 */
export async function saveDraft(author: Author, postId: string, input: DraftInput) {
  const data = draftSchema.parse(input);
  return withAudit(actorOf(author), async (tx, audit) => {
    const post = await ownPost(tx, author, postId);
    if (!AUTHOR_EDITABLE.includes(post.status)) throw new BlogError("notEditable");
    if (data.autosave && post.lastAutosavedAt) {
      const settings = await tx.platformSettings.findUnique({ where: { id: "main" } });
      const interval = (settings?.autosaveMinIntervalSeconds ?? 10) * 1000;
      if (Date.now() - post.lastAutosavedAt.getTime() < interval) {
        throw new BlogError("autosaveTooSoon");
      }
    }
    const language = post.language ?? "TR";
    const draft = await validateDraft(tx, author.id, data, {
      document: storedDocument(post.contentJson),
    });
    const updated = await tx.blogPost.update({
      where: { id: post.id },
      data: {
        [titleColumn(language)]: draft.title,
        [excerptColumn(language)]: draft.excerpt,
        [contentColumn(language)]: draft.html,
        contentJson: draft.document,
        coverPath: draft.coverPath,
        ...(data.autosave ? { lastAutosavedAt: new Date() } : {}),
      },
    });
    await replaceTags(tx, post.id, draft.tagIds);
    await syncMediaUsage(tx, "BLOG_POST", post.id, { required: { content: draft.imagePaths } });
    if (!data.autosave) {
      audit({
        action: "blog_post.draft_saved",
        targetType: "blog_post",
        targetId: post.id,
        changes: fieldChanges(post, updated, [
          titleColumn(language),
          excerptColumn(language),
          "coverPath",
        ]),
      });
    }
    return updated;
  });
}

/** Sends a draft to review: complete, within the pending limit and the daily submission quota. */
export async function submitPost(author: Author, postId: string) {
  const events: string[] = [];
  const result = await withAudit(actorOf(author), async (tx, audit) => {
    const post = await ownPost(tx, author, postId);
    const to = transition("submit", post);
    const language = post.language ?? "TR";
    checkComplete(
      post[titleColumn(language)] ?? "",
      post[excerptColumn(language)] ?? "",
      storedDocument(post.contentJson),
    );

    await lockUserQuota(tx, author.id);
    const limits = await readLimits(tx);
    if ((await pendingItems(tx, author.id)) >= limits.maxPendingItems)
      throw new BlogError("pendingLimit");
    // A first submission counts as a new post; a resubmission after review as a revision.
    if (post.firstSubmittedAt) {
      await chargeDaily(tx, author.id, "REVISIONS_SUBMITTED", limits.dailyRevisionSubmissions);
    } else {
      await chargeDaily(tx, author.id, "POSTS_SUBMITTED", limits.dailyPostSubmissions);
    }
    const now = new Date();
    const updated = await tx.blogPost.update({
      where: { id: post.id },
      data: { status: to, submittedAt: now, firstSubmittedAt: post.firstSubmittedAt ?? now },
    });
    audit({ action: "blog_post.submitted", targetType: "blog_post", targetId: post.id });
    events.push(
      await emitEvent(
        tx,
        "blog.submitted",
        { postId: post.id, title: post[titleColumn(language)] || post.slug },
        { actorId: author.id, targetType: "blog_post", targetId: post.id },
      ),
    );
    return updated;
  });
  dispatchAfterResponse(events);
  return result;
}

/** Takes a post back from the review queue (only before it was reviewed). */
export async function withdrawPost(author: Author, postId: string) {
  return withAudit(actorOf(author), async (tx, audit) => {
    const post = await ownPost(tx, author, postId);
    const updated = await tx.blogPost.update({
      where: { id: post.id },
      data: { status: transition("withdraw", post), submittedAt: null },
    });
    audit({ action: "blog_post.withdrawn", targetType: "blog_post", targetId: post.id });
    return updated;
  });
}

/** The author deletes their own post, in any status (with its revisions). */
export async function deleteOwnPost(author: Author, postId: string) {
  const deleted = await withAudit(actorOf(author), async (tx, audit) => {
    const post = await ownPost(tx, author, postId);
    await clearMediaUsage(tx, "BLOG_POST", post.id);
    const revisions = await tx.blogPostRevision.findMany({
      where: { postId: post.id },
      select: { id: true },
    });
    for (const revision of revisions) await clearMediaUsage(tx, "BLOG_POST_REVISION", revision.id);
    await tx.blogPost.delete({ where: { id: post.id } });
    audit({
      action: "blog_post.deleted",
      targetType: "blog_post",
      targetId: post.id,
      metadata: { status: post.status, byAuthor: true },
    });
    return post;
  });
  if (deleted.status === "PUBLISHED") invalidatePublic(deleted.slug);
  return deleted;
}

// --- author: revisions of published posts ----------------------------------------------------

async function openRevision(tx: Tx, postId: string) {
  return tx.blogPostRevision.findFirst({
    where: { postId, status: { in: [...OPEN_REVISION] } },
    orderBy: { number: "desc" },
  });
}

/**
 * Opens a revision of a published post, starting from the live version; returns the open one if
 * there is one already (at most one per post, held by the post's row lock).
 */
export async function startRevision(author: Author, postId: string) {
  return withAudit(actorOf(author), async (tx, audit) => {
    const post = await ownPost(tx, author, postId);
    if (post.status !== "PUBLISHED") throw new BlogError("notEditable");
    const existing = await openRevision(tx, post.id);
    if (existing) return existing;
    const language = post.language ?? "TR";
    const last = await tx.blogPostRevision.aggregate({
      where: { postId: post.id },
      _max: { number: true },
    });
    const tags = await tx.blogPostTag.findMany({
      where: { blogPostId: post.id },
      select: { tagId: true },
    });
    const document = storedDocument(post.contentJson);
    const revision = await tx.blogPostRevision.create({
      data: {
        postId: post.id,
        number: (last._max.number ?? 0) + 1,
        authorId: author.id,
        status: "DRAFT",
        title: post[titleColumn(language)] ?? "",
        excerpt: post[excerptColumn(language)] ?? "",
        contentJson: document,
        contentHtml: renderDocument(document),
        coverPath: post.coverPath,
        tagIds: tags.map((tag) => tag.tagId),
      },
    });
    await syncMediaUsage(tx, "BLOG_POST_REVISION", revision.id, {
      required: { content: documentImages(document).map((image) => image.path) },
    });
    audit({
      action: "blog_post.revision_started",
      targetType: "blog_post",
      targetId: post.id,
      metadata: { revision: revision.number },
    });
    return revision;
  });
}

async function ownRevision(tx: Tx, author: Author, revisionId: string) {
  const revision = await tx.blogPostRevision.findUnique({ where: { id: revisionId } });
  if (!revision) throw new BlogNotFound();
  const post = await ownPost(tx, author, revision.postId);
  // Re-read under the post's lock.
  const locked = await tx.blogPostRevision.findUniqueOrThrow({ where: { id: revisionId } });
  return { post, revision: locked };
}

export async function saveRevision(author: Author, revisionId: string, input: DraftInput) {
  const data = draftSchema.parse(input);
  return withAudit(actorOf(author), async (tx, audit) => {
    const { post, revision } = await ownRevision(tx, author, revisionId);
    if (!AUTHOR_EDITABLE_REVISION.includes(revision.status)) throw new BlogError("notEditable");
    const draft = await validateDraft(tx, author.id, data, {
      document: storedDocument(revision.contentJson),
    });
    const updated = await tx.blogPostRevision.update({
      where: { id: revision.id },
      data: {
        title: draft.title,
        excerpt: draft.excerpt,
        contentJson: draft.document,
        contentHtml: draft.html,
        coverPath: draft.coverPath,
        tagIds: draft.tagIds,
      },
    });
    await syncMediaUsage(tx, "BLOG_POST_REVISION", revision.id, {
      required: { content: draft.imagePaths },
    });
    if (!data.autosave) {
      audit({
        action: "blog_post.revision_saved",
        targetType: "blog_post",
        targetId: post.id,
        metadata: { revision: revision.number },
      });
    }
    return updated;
  });
}

export async function submitRevision(author: Author, revisionId: string) {
  const events: string[] = [];
  const result = await withAudit(actorOf(author), async (tx, audit) => {
    const { post, revision } = await ownRevision(tx, author, revisionId);
    const to = revisionStep("submit", revision);
    checkComplete(revision.title, revision.excerpt, storedDocument(revision.contentJson));
    await lockUserQuota(tx, author.id);
    const limits = await readLimits(tx);
    if ((await pendingItems(tx, author.id)) >= limits.maxPendingItems)
      throw new BlogError("pendingLimit");
    await chargeDaily(tx, author.id, "REVISIONS_SUBMITTED", limits.dailyRevisionSubmissions);
    const updated = await tx.blogPostRevision.update({
      where: { id: revision.id },
      data: { status: to, submittedAt: new Date() },
    });
    audit({
      action: "blog_post.revision_submitted",
      targetType: "blog_post",
      targetId: post.id,
      metadata: { revision: revision.number },
    });
    events.push(
      await emitEvent(
        tx,
        "blog.revision_submitted",
        { postId: post.id, revisionId: revision.id, title: revision.title || post.slug },
        { actorId: author.id, targetType: "blog_post", targetId: post.id },
      ),
    );
    return updated;
  });
  dispatchAfterResponse(events);
  return result;
}

export async function withdrawRevision(author: Author, revisionId: string) {
  return withAudit(actorOf(author), async (tx, audit) => {
    const { post, revision } = await ownRevision(tx, author, revisionId);
    const updated = await tx.blogPostRevision.update({
      where: { id: revision.id },
      data: { status: revisionStep("withdraw", revision), submittedAt: null },
    });
    audit({
      action: "blog_post.revision_withdrawn",
      targetType: "blog_post",
      targetId: post.id,
      metadata: { revision: revision.number },
    });
    return updated;
  });
}

// --- review ----------------------------------------------------------------------------------

export const reviewNoteSchema = z.string().trim().max(2000);

function requireReviewer(reviewer: Pick<Profile, "role">, admin = false) {
  if (!hasPermission(reviewer.role, admin ? "content.manage" : "blog.review")) {
    throw new BlogError("invalidTransition");
  }
}

/**
 * A reviewer's decision on a submitted post. `requestChanges`, `reject` and `archive` need a
 * note (shown to the author on "My posts").
 */
export async function reviewPost(
  reviewer: Pick<Profile, "id" | "role">,
  postId: string,
  action: "approve" | "requestChanges" | "reject" | "archive" | "republish",
  noteInput?: string,
) {
  requireReviewer(reviewer, action === "republish");
  const note = reviewNoteSchema.parse(noteInput ?? "");
  if (action !== "approve" && action !== "republish" && !note)
    throw new BlogError("reasonRequired");
  const events: string[] = [];
  const updated = await withAudit(actorOf(reviewer), async (tx, audit) => {
    const post = await reviewablePost(tx, postId);
    const to = transition(action, post);
    const now = new Date();
    if (action === "archive") {
      await tx.blogPostRevision.updateMany({
        where: { postId: post.id, status: { in: [...OPEN_REVISION] } },
        data: { status: "SUPERSEDED" },
      });
    }
    const result = await tx.blogPost.update({
      where: { id: post.id },
      data: {
        status: to,
        reviewedAt: now,
        reviewedById: reviewer.id,
        reviewNote: note || null,
        ...(action === "approve" && !post.publishedAt ? { publishedAt: now } : {}),
      },
    });
    audit({
      action: `blog_post.${REVIEW_AUDIT[action]}`,
      targetType: "blog_post",
      targetId: post.id,
      reason: note || null,
      changes: fieldChanges({ status: post.status }, { status: to }),
    });
    const title = post[titleColumn(post.language ?? "TR")] || post.slug;
    const meta = { actorId: reviewer.id, targetType: "blog_post", targetId: post.id };
    events.push(
      await emitEvent(
        tx,
        "blog.author_status_changed",
        { postId: post.id, title, decision: AUTHOR_DECISION[action], revision: false },
        meta,
      ),
    );
    if (to === "PUBLISHED") {
      events.push(
        await emitEvent(tx, "blog.published", { postId: post.id, slug: post.slug, title }, meta),
      );
    }
    return result;
  });
  dispatchAfterResponse(events);
  if (action === "approve" || action === "archive" || action === "republish")
    invalidatePublic(updated.slug);
  return updated;
}

/** The decision as the author's e-mail names it. */
const AUTHOR_DECISION = {
  approve: "approved",
  requestChanges: "changesRequested",
  reject: "rejected",
  archive: "archived",
  republish: "republished",
} as const;

const REVIEW_AUDIT = {
  approve: "approved",
  requestChanges: "changes_requested",
  reject: "rejected",
  archive: "archived",
  republish: "republished",
} as const;

/**
 * A reviewer's decision on a revision. Approval copies the revision onto the live post in the
 * same transaction; tags deleted since the revision was written are skipped and named in the
 * review note.
 */
export async function reviewRevision(
  reviewer: Pick<Profile, "id" | "role">,
  revisionId: string,
  action: "approve" | "requestChanges" | "reject",
  noteInput?: string,
) {
  requireReviewer(reviewer);
  const note = reviewNoteSchema.parse(noteInput ?? "");
  if (action !== "approve" && !note) throw new BlogError("reasonRequired");
  const events: string[] = [];
  const result = await withAudit(actorOf(reviewer), async (tx, audit) => {
    const candidate = await tx.blogPostRevision.findUnique({ where: { id: revisionId } });
    if (!candidate) throw new BlogNotFound();
    const post = await reviewablePost(tx, candidate.postId);
    const revision = await tx.blogPostRevision.findUniqueOrThrow({ where: { id: revisionId } });
    const to = revisionStep(action, revision);
    const now = new Date();
    let finalNote = note;

    if (action === "approve") {
      if (post.status !== "PUBLISHED") throw new BlogError("invalidTransition");
      const language = post.language ?? "TR";
      const existing = await tx.tag.findMany({
        where: { id: { in: revision.tagIds } },
        select: { id: true },
      });
      const kept = existing.map((tag) => tag.id);
      const dropped = revision.tagIds.filter((id) => !kept.includes(id));
      if (dropped.length > 0) {
        finalNote = [note, `Skipped tags no longer available: ${dropped.length}`]
          .filter(Boolean)
          .join("\n");
      }
      await tx.blogPost.update({
        where: { id: post.id },
        data: {
          [titleColumn(language)]: revision.title,
          [excerptColumn(language)]: revision.excerpt,
          [contentColumn(language)]: revision.contentHtml,
          contentJson: storedDocument(revision.contentJson),
          coverPath: revision.coverPath,
          reviewedAt: now,
          reviewedById: reviewer.id,
        },
      });
      await replaceTags(tx, post.id, kept);
      const document = storedDocument(revision.contentJson);
      await syncMediaUsage(tx, "BLOG_POST", post.id, {
        required: { content: documentImages(document).map((image) => image.path) },
      });
    }

    const updated = await tx.blogPostRevision.update({
      where: { id: revision.id },
      data: {
        status: to,
        reviewedAt: now,
        reviewedById: reviewer.id,
        reviewNote: finalNote || null,
      },
    });
    audit({
      action: `blog_post.revision_${REVIEW_AUDIT[action]}`,
      targetType: "blog_post",
      targetId: post.id,
      reason: finalNote || null,
      metadata: { revision: revision.number },
    });
    events.push(
      await emitEvent(
        tx,
        "blog.author_status_changed",
        {
          postId: post.id,
          title: revision.title || post.slug,
          decision: AUTHOR_DECISION[action],
          revision: true,
        },
        { actorId: reviewer.id, targetType: "blog_post", targetId: post.id },
      ),
    );
    return { revision: updated, slug: post.slug };
  });
  dispatchAfterResponse(events);
  if (action === "approve") invalidatePublic(result.slug);
  return result.revision;
}

// --- reads -----------------------------------------------------------------------------------

/** The author's posts with the latest revision and review notes ("My posts"). */
export function listOwnPosts(authorId: string, status?: BlogPost["status"]) {
  return prisma.blogPost.findMany({
    where: { authorId, kind: "COMMUNITY", ...(status ? { status } : {}) },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      slug: true,
      language: true,
      titleTr: true,
      titleEn: true,
      status: true,
      reviewNote: true,
      submittedAt: true,
      publishedAt: true,
      updatedAt: true,
      revisions: {
        orderBy: { number: "desc" },
        take: 1,
        select: { id: true, number: true, status: true, reviewNote: true, submittedAt: true },
      },
    },
  });
}

/** Posts and revisions waiting for review, oldest first. */
export async function reviewQueue() {
  const [posts, revisions] = await Promise.all([
    prisma.blogPost.findMany({
      where: { kind: "COMMUNITY", status: "PENDING_REVIEW" },
      orderBy: { submittedAt: "asc" },
      select: {
        id: true,
        slug: true,
        language: true,
        titleTr: true,
        titleEn: true,
        submittedAt: true,
        authorId: true,
      },
    }),
    prisma.blogPostRevision.findMany({
      where: { status: "PENDING_REVIEW" },
      orderBy: { submittedAt: "asc" },
      select: {
        id: true,
        number: true,
        title: true,
        submittedAt: true,
        postId: true,
        authorId: true,
      },
    }),
  ]);
  return { posts, revisions };
}
