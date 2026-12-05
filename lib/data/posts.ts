import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { CacheTags } from "@/lib/cache/tags";
import { sanitizeHtml, sanitizeUserHtml } from "@/lib/sanitize/html";
import { optimizeImagesIn } from "@/lib/data/html-images";
import { presentPost, publicPostQuery } from "@/lib/data/present";
import { adjacentPosts } from "@/lib/blog/adjacent";
import { PUBLISHED_POST } from "@/lib/blog/visibility";

export async function getPublishedPosts() {
  "use cache: remote";
  cacheTag(CacheTags.posts);
  cacheLife("hours");
  const rows = await prisma.blogPost.findMany({
    ...publicPostQuery,
    where: PUBLISHED_POST,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(presentPost);
}

export async function getPublishedPostBySlug(slug: string) {
  "use cache: remote";
  cacheTag(CacheTags.posts, CacheTags.post(slug));
  cacheLife("hours");
  const row = await prisma.blogPost.findFirst({
    ...publicPostQuery,
    where: { slug, ...PUBLISHED_POST },
  });
  const post = row && presentPost(row);
  // Rendered with dangerouslySetInnerHTML: sanitize again on read (rows may predate S4). Users'
  // posts keep their nofollow / ugc links.
  if (!post) return null;
  const sanitize = post.kind === "COMMUNITY" ? sanitizeUserHtml : sanitizeHtml;
  return {
    ...post,
    ...(await optimizeImagesIn({
      contentTr: sanitize(post.contentTr),
      contentEn: sanitize(post.contentEn),
    })),
  };
}

export async function getPublishedPostSlugs(): Promise<string[]> {
  const rows = await prisma.blogPost.findMany({
    where: PUBLISHED_POST,
    select: { slug: true },
  });
  return rows.map((row) => row.slug);
}

/**
 * Published posts for the sitemap: a community post carries its one language, so it is listed
 * under that locale only (like its canonical URL).
 */
export async function getPublishedPostSitemapEntries(): Promise<
  { slug: string; locale: "tr" | "en" | null }[]
> {
  const rows = await prisma.blogPost.findMany({
    where: PUBLISHED_POST,
    select: { slug: true, kind: true, language: true },
  });
  return rows.map((row) => ({
    slug: row.slug,
    locale: row.kind === "COMMUNITY" && row.language ? (row.language === "EN" ? "en" : "tr") : null,
  }));
}

/** The older and newer published post around `slug` (by publication date). */
export async function getAdjacentPosts(slug: string) {
  "use cache: remote";
  cacheTag(CacheTags.posts);
  cacheLife("hours");
  const rows = await prisma.blogPost.findMany({
    where: PUBLISHED_POST,
    select: { slug: true, titleTr: true, titleEn: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { slug: "asc" }],
  });
  return adjacentPosts(rows, slug);
}
