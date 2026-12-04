import "server-only";
import type { BlogPostStatus, Prisma, RevisionStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readLimits, imageQuotaUsage, todayCount, type ImageQuotaUsage } from "@/lib/quota/service";
import { mediaUrl } from "@/lib/media/url";
import { documentSchema, type CommunityDocument } from "./content";
import { AUTHOR_EDITABLE, AUTHOR_EDITABLE_REVISION, OPEN_REVISION } from "./status";

/**
 * Reads for the author's own screens ("My posts", the editor). Always filtered by the author:
 * someone else's post is "not found", like a missing one.
 */

const EMPTY: CommunityDocument = { type: "doc", content: [] };

function document(value: Prisma.JsonValue | null): CommunityDocument {
  const parsed = documentSchema.safeParse(value);
  return parsed.success ? parsed.data : EMPTY;
}

export interface EditorContent {
  title: string;
  excerpt: string;
  content: CommunityDocument;
  coverPath: string | null;
  coverUrl: string | null;
  tagIds: string[];
}

export type EditorTarget =
  | { kind: "post"; id: string; status: BlogPostStatus; editable: boolean }
  | { kind: "revision"; id: string; number: number; status: RevisionStatus; editable: boolean };

export interface OwnPostForEditing {
  postId: string;
  slug: string;
  language: "TR" | "EN";
  postStatus: BlogPostStatus;
  /** What the editor works on: the post itself, or the open revision of a published post. */
  target: EditorTarget | null;
  content: EditorContent;
  reviewNote: string | null;
}

/** The author's post for the editor, or null (missing or someone else's). */
export async function ownPostForEditing(
  authorId: string,
  postId: string,
): Promise<OwnPostForEditing | null> {
  const post = await prisma.blogPost.findFirst({
    where: { id: postId, authorId, kind: "COMMUNITY" },
    include: { tags: { select: { tagId: true } } },
  });
  if (!post) return null;
  const language = post.language ?? "TR";
  const base = {
    postId: post.id,
    slug: post.slug,
    language,
    postStatus: post.status,
  };
  if (post.status === "PUBLISHED" || post.status === "ARCHIVED") {
    const revision =
      post.status === "PUBLISHED"
        ? await prisma.blogPostRevision.findFirst({
            where: { postId: post.id, status: { in: [...OPEN_REVISION] } },
            orderBy: { number: "desc" },
          })
        : null;
    if (revision) {
      return {
        ...base,
        target: {
          kind: "revision",
          id: revision.id,
          number: revision.number,
          status: revision.status,
          editable: AUTHOR_EDITABLE_REVISION.includes(revision.status),
        },
        content: {
          title: revision.title,
          excerpt: revision.excerpt,
          content: document(revision.contentJson),
          coverPath: revision.coverPath,
          coverUrl: mediaUrl(revision.coverPath),
          tagIds: revision.tagIds,
        },
        reviewNote: revision.reviewNote,
      };
    }
  }
  return {
    ...base,
    // A published post without an open revision is read-only until one is started.
    target:
      post.status === "PUBLISHED" || post.status === "ARCHIVED"
        ? null
        : {
            kind: "post",
            id: post.id,
            status: post.status,
            editable: AUTHOR_EDITABLE.includes(post.status),
          },
    content: {
      title: (language === "TR" ? post.titleTr : post.titleEn) ?? "",
      excerpt: (language === "TR" ? post.excerptTr : post.excerptEn) ?? "",
      content: document(post.contentJson),
      coverPath: post.coverPath,
      coverUrl: mediaUrl(post.coverPath),
      tagIds: post.tags.map((tag) => tag.tagId),
    },
    reviewNote: post.reviewNote,
  };
}

export interface AuthorUsage {
  postsToday: number;
  revisionsToday: number;
  pending: number;
  images: ImageQuotaUsage;
  limits: {
    dailyPostSubmissions: number;
    dailyRevisionSubmissions: number;
    maxPendingItems: number;
  };
}

/** Quota usage for "My posts". */
export async function authorUsage(authorId: string): Promise<AuthorUsage> {
  return prisma.$transaction(async (tx) => {
    const [limits, posts, revisions, pendingPosts, pendingRevisions, images] = await Promise.all([
      readLimits(tx),
      todayCount(tx, authorId, "POSTS_SUBMITTED"),
      todayCount(tx, authorId, "REVISIONS_SUBMITTED"),
      tx.blogPost.count({ where: { authorId, status: "PENDING_REVIEW" } }),
      tx.blogPostRevision.count({ where: { authorId, status: "PENDING_REVIEW" } }),
      imageQuotaUsage(tx, authorId),
    ]);
    return {
      postsToday: Number(posts),
      revisionsToday: Number(revisions),
      pending: pendingPosts + pendingRevisions,
      images,
      limits: {
        dailyPostSubmissions: limits.dailyPostSubmissions,
        dailyRevisionSubmissions: limits.dailyRevisionSubmissions,
        maxPendingItems: limits.maxPendingItems,
      },
    };
  });
}

/** Limits the editor shows next to its fields. */
export async function editorLimits() {
  const settings = await prisma.platformSettings.findUnique({ where: { id: "main" } });
  return {
    titleMax: settings?.titleMaxLength ?? 120,
    excerptMax: settings?.excerptMaxLength ?? 300,
    contentMax: settings?.contentMaxChars ?? 60_000,
    imageMax: settings?.maxImagesPerPost ?? 15,
    autosaveSeconds: settings?.autosaveMinIntervalSeconds ?? 10,
  };
}
export type EditorLimits = Awaited<ReturnType<typeof editorLimits>>;

/** Tags users may choose (existing, visible ones). */
export function selectableTags() {
  return prisma.tag.findMany({
    where: { hidden: false },
    select: { id: true, name: true, nameTr: true, nameEn: true },
    orderBy: { name: "asc" },
  });
}
