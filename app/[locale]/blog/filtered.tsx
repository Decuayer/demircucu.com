"use client";

import { Suspense, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { ParamReader, TagFilterBar, useTagFilter } from "@/components/tags/tag-filter";
import { cn } from "@/lib/utils";
import type { TagFilterData } from "@/lib/data/skills";
import BlogClient, { type BlogClientProps } from "./client";

type Post = BlogClientProps["posts"][number];
export type PostSource = "owner" | "community";
const SOURCES = ["all", "owner", "community"] as const;

/** `?from=owner|community` and `?author=<username>` over a list (after the tag filter). */
export function filterPosts<T extends Pick<Post, "kind" | "author">>(
  posts: readonly T[],
  from: string | null,
  author: string | null,
): T[] {
  return posts.filter((post) => {
    if (from === "owner" && post.kind !== "OWNER") return false;
    if (from === "community" && post.kind !== "COMMUNITY") return false;
    if (author && post.author?.username !== author) return false;
    return true;
  });
}

function SourceFilter({ current }: { current: PostSource | null }) {
  const t = useTranslations("blog.sources");
  return (
    <nav aria-label={t("label")} className="mb-6 flex justify-center">
      <ul className="inline-flex gap-1 rounded-full border border-border/60 bg-muted/40 p-1 text-sm">
        {SOURCES.map((source) => {
          const active = (current ?? "all") === source;
          return (
            <li key={source}>
              <Link
                href={source === "all" ? "/blog" : { pathname: "/blog", query: { from: source } }}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex rounded-full px-3 py-1 font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(source)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Filters of the blog list: source (all, the owner's posts, community), author and tag, all in
 * the URL. The server renders the full list (static); filters apply once the URL is read.
 */
export default function FilteredBlog({
  posts,
  filterData,
}: {
  posts: BlogClientProps["posts"];
  filterData: TagFilterData;
}) {
  const locale = useLocale();
  const t = useTranslations("blog");
  const [from, setFrom] = useState<string | null>(null);
  const [author, setAuthor] = useState<string | null>(null);
  const { items, active, reader } = useTagFilter(posts, "tag", filterData, locale);
  const shown = filterPosts(items, from, author);
  const source: PostSource | null = from === "owner" || from === "community" ? from : null;
  const authorName = author
    ? posts.find((post) => post.author?.username === author)?.author?.name
    : null;

  return (
    <>
      {reader}
      <Suspense fallback={null}>
        <ParamReader param="from" onChange={setFrom} />
        <ParamReader param="author" onChange={setAuthor} />
      </Suspense>
      <BlogClient
        posts={shown}
        filter={
          <>
            <SourceFilter current={author ? "community" : source} />
            {author && (
              <div className="mb-8 flex flex-wrap items-center justify-center gap-3 text-sm">
                <span className="text-muted-foreground" data-testid="author-filter">
                  {t("byAuthor", { name: authorName ?? `@${author}` })}
                </span>
                <Link
                  href="/blog"
                  className="inline-flex items-center gap-1 rounded-full border border-border/50 px-2 py-1 text-xs hover:bg-accent"
                >
                  <X aria-hidden className="h-3 w-3" />
                  {t("clearAuthor")}
                </Link>
              </div>
            )}
            <TagFilterBar active={active} count={shown.length} />
          </>
        }
        filtered={!!active || !!source || !!author}
      />
    </>
  );
}
