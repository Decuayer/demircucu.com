import type { BlogPostStatus, Prisma } from "@prisma/client";

/**
 * The one rule for which blog posts the public sees. Every public read (lists, detail, sitemap,
 * skills, analytics, comments and likes) filters with this; the legacy `published` flag is not
 * read anywhere (it only mirrors the status until the contract migration drops it).
 */
export const PUBLISHED_POST = { status: "PUBLISHED" } as const satisfies Prisma.BlogPostWhereInput;

export function isPublishedStatus(status: BlogPostStatus): boolean {
  return status === "PUBLISHED";
}
