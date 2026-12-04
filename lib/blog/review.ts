import "server-only";
import type { Prisma } from "@prisma/client";
import { diffWords } from "diff";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getPublicDisplayName } from "@/lib/users/display-name";
import { sanitizeUserHtml } from "@/lib/sanitize/html";
import { documentSchema, documentText } from "./content";
import { OPEN_REVISION } from "./status";

/**
 * Reads of the review screens (G3): the queue with filters and the review of one post, with a
 * word diff between the live version and the revision under review. Permission checks are in
 * lib/data/admin.ts.
 */

export const reviewQueueSchema = z.object({
  kind: z.enum(["all", "posts", "revisions"]).default("all"),
  language: z.enum(["TR", "EN"]).optional(),
  dir: z.enum(["asc", "desc"]).default("asc"),
});

const authorSelect = {
  id: true,
  email: true,
  name: true,
  username: true,
  displayNamePreference: true,
} as const satisfies Prisma.ProfileSelect;

type AuthorRow = Prisma.ProfileGetPayload<{ select: typeof authorSelect }>;
const authorLabel = (author: AuthorRow | null) =>
  author
    ? (getPublicDisplayName({ ...author, displayNamePreference: "FULL_NAME" }) ?? author.email)
    : null;

export interface QueueItem {
  kind: "post" | "revision";
  postId: string;
  revisionNumber: number | null;
  title: string;
  language: "TR" | "EN" | null;
  author: string | null;
  submittedAt: Date | null;
}

/** Posts and revisions waiting for review; oldest first by default. */
export async function reviewQueueView(
  input: z.input<typeof reviewQueueSchema>,
): Promise<QueueItem[]> {
  const query = reviewQueueSchema.parse(input);
  const [posts, revisions] = await Promise.all([
    query.kind === "revisions"
      ? []
      : prisma.blogPost.findMany({
          where: {
            kind: "COMMUNITY",
            status: "PENDING_REVIEW",
            ...(query.language ? { language: query.language } : {}),
          },
          select: {
            id: true,
            slug: true,
            language: true,
            titleTr: true,
            titleEn: true,
            submittedAt: true,
            author: { select: authorSelect },
          },
        }),
    query.kind === "posts"
      ? []
      : prisma.blogPostRevision.findMany({
          where: {
            status: "PENDING_REVIEW",
            ...(query.language ? { post: { language: query.language } } : {}),
          },
          select: {
            number: true,
            title: true,
            submittedAt: true,
            post: { select: { id: true, language: true } },
            author: { select: authorSelect },
          },
        }),
  ]);
  const items: QueueItem[] = [
    ...posts.map((post) => ({
      kind: "post" as const,
      postId: post.id,
      revisionNumber: null,
      title: (post.language === "EN" ? post.titleEn : post.titleTr) || post.slug,
      language: post.language,
      author: authorLabel(post.author),
      submittedAt: post.submittedAt,
    })),
    ...revisions.map((revision) => ({
      kind: "revision" as const,
      postId: revision.post.id,
      revisionNumber: revision.number,
      title: revision.title,
      language: revision.post.language,
      author: authorLabel(revision.author),
      submittedAt: revision.submittedAt,
    })),
  ];
  const time = (item: QueueItem) => item.submittedAt?.getTime() ?? 0;
  return items.sort((a, b) => (query.dir === "asc" ? time(a) - time(b) : time(b) - time(a)));
}

export interface DiffPart {
  value: string;
  added: boolean;
  removed: boolean;
}

function wordDiff(before: string, after: string): DiffPart[] {
  return diffWords(before, after).map((part) => ({
    value: part.value,
    added: Boolean(part.added),
    removed: Boolean(part.removed),
  }));
}

function plain(json: Prisma.JsonValue | null): string {
  const parsed = documentSchema.safeParse(json);
  return parsed.success ? documentText(parsed.data) : "";
}

/** One community post for review: the live version, the open revision and their differences. */
export async function reviewDetail(postId: string) {
  const post = await prisma.blogPost.findFirst({
    where: { id: postId, kind: "COMMUNITY" },
    include: {
      author: { select: authorSelect },
      tags: { include: { tag: { select: { name: true } } } },
    },
  });
  if (!post) return null;
  const language = post.language ?? "TR";
  const live = {
    title: (language === "EN" ? post.titleEn : post.titleTr) ?? "",
    excerpt: (language === "EN" ? post.excerptEn : post.excerptTr) ?? "",
    html: sanitizeUserHtml((language === "EN" ? post.contentEn : post.contentTr) ?? ""),
    text: plain(post.contentJson),
  };
  const revision = await prisma.blogPostRevision.findFirst({
    where: { postId, status: { in: [...OPEN_REVISION] } },
    orderBy: { number: "desc" },
    include: { author: { select: authorSelect } },
  });
  const revisionView = revision
    ? {
        id: revision.id,
        number: revision.number,
        status: revision.status,
        submittedAt: revision.submittedAt,
        reviewNote: revision.reviewNote,
        title: revision.title,
        excerpt: revision.excerpt,
        html: sanitizeUserHtml(revision.contentHtml),
        diff: {
          title: wordDiff(live.title, revision.title),
          excerpt: wordDiff(live.excerpt, revision.excerpt),
          content: wordDiff(live.text, plain(revision.contentJson)),
        },
        coverChanged: revision.coverPath !== post.coverPath,
      }
    : null;
  return {
    post: {
      id: post.id,
      slug: post.slug,
      status: post.status,
      language,
      submittedAt: post.submittedAt,
      publishedAt: post.publishedAt,
      reviewNote: post.reviewNote,
      tags: post.tags.map((item) => item.tag.name),
      author: post.author ? { id: post.author.id, label: authorLabel(post.author) } : null,
      ...live,
    },
    revision: revisionView,
  };
}
export type ReviewDetail = NonNullable<Awaited<ReturnType<typeof reviewDetail>>>;
