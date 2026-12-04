"use client";

import { formatDate } from "@/lib/format-date";
import { useTranslations } from "next-intl";
import { readingMinutes } from "@/lib/reading-time";
import { Link } from "@/i18n/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eye, Clock, ArrowRight, TrendingUp, Newspaper } from "lucide-react";
import { getTranslated } from "@/lib/i18n-utils";
import { useParams } from "next/navigation";
import { PageHeader, PageShell } from "@/components/layout/page-header";
import { EmptyState } from "@/components/layout/empty-state";

import type { PublicPost } from "@/lib/types/content";
import { TagChips } from "@/components/tags/tag-chips";
import { LanguageBadge, PostAuthor } from "@/components/blog/post-author";

type BlogPostWithTags = PublicPost;

function PostCard({ post }: { post: BlogPostWithTags }) {
  const t = useTranslations("blog");
  const params = useParams();
  const locale = params.locale as string;
  const content = getTranslated(post, "content", locale);
  return (
    <div className="reveal">
      <Card className="group relative h-full border-border/50 bg-card/50 transition-all duration-300 hover:border-primary/40 hover:bg-card hover:shadow-lg">
        <CardContent className="space-y-4 p-6">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span>
                {readingMinutes(content)} {t("readTime")}
              </span>
            </div>
            <span>·</span>
            <div className="flex items-center gap-1">
              <Eye className="h-3 w-3" />
              <span>{post.viewCount}</span>
            </div>
            <span>·</span>
            <time>{formatDate(post.createdAt, locale)}</time>
          </div>
          <h2
            className="text-h3 transition-colors group-hover:text-link"
            lang={
              post.contentLanguage && post.contentLanguage !== locale
                ? post.contentLanguage
                : undefined
            }
          >
            {/* Stretched link: the whole card opens the post; tag chips and the author sit above it. */}
            <Link href={`/blog/${post.slug}`} className="after:absolute after:inset-0">
              {getTranslated(post, "title", locale)}
            </Link>
          </h2>
          <p
            className="text-sm leading-relaxed text-muted-foreground"
            lang={
              post.contentLanguage && post.contentLanguage !== locale
                ? post.contentLanguage
                : undefined
            }
          >
            {getTranslated(post, "excerpt", locale)}
          </p>
          {post.kind === "COMMUNITY" && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <PostAuthor author={post.author} />
              {post.contentLanguage && <LanguageBadge language={post.contentLanguage} />}
            </div>
          )}
          <TagChips tags={post.tags} locale={locale} chipClassName="text-xs" />
          <div className="flex items-center pt-1 text-sm font-medium text-link">
            {t("readMore")}{" "}
            <ArrowRight className="ml-1 h-3 w-3 transition-transform group-hover:translate-x-1" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export interface BlogClientProps {
  posts: BlogPostWithTags[];
  /** Active tag filter bar (from the filtered wrapper). */
  filter?: React.ReactNode;
  /** A tag filter is active (an empty list then offers to clear it). */
  filtered?: boolean;
}

/** "Most read" is a second order only worth offering once there are a few posts to rank. */
export const MOST_READ_MIN_POSTS = 4;

export default function BlogClient({ posts, filter, filtered = false }: BlogClientProps) {
  const t = useTranslations("blog");
  const tCommon = useTranslations("common");
  const mostRead = [...posts].sort((a, b) => b.viewCount - a.viewCount);
  const latest = [...posts].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <PageShell>
      <PageHeader title={t("title")} />

      {filter}

      {posts.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title={t("emptyTitle")}
          description={filtered ? t("emptyFiltered") : t("emptyNone")}
          action={
            filtered && (
              <Link href="/blog" className="text-sm font-medium text-link hover:underline">
                {tCommon("clearFilter")}
              </Link>
            )
          }
        />
      ) : posts.length < MOST_READ_MIN_POSTS ? (
        <div data-testid="post-list" className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {latest.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <Tabs defaultValue="latest" className="w-full">
          <TabsList className="mx-auto mb-8 grid w-full max-w-md grid-cols-2 bg-accent/50">
            <TabsTrigger value="latest" className="flex items-center gap-2">
              <Clock className="h-4 w-4" />
              {t("latest")}
            </TabsTrigger>
            <TabsTrigger value="popular" className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              {t("mostRead")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="latest">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {latest.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          </TabsContent>

          <TabsContent value="popular">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {mostRead.map((post) => (
                <PostCard key={post.id} post={post} />
              ))}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </PageShell>
  );
}
