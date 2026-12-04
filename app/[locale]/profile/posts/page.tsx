import type { BlogPostStatus } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { requireUserPage } from "@/lib/auth/guards";
import { listOwnPosts } from "@/lib/blog/community";
import { authorUsage } from "@/lib/blog/author";
import { formatDate } from "@/lib/format-date";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SettingsBlock } from "@/components/profile/section";
import { PostRowActions } from "@/components/community/my-posts";
import { UsageMeter } from "@/components/community/usage-meter";

const STATUSES: BlogPostStatus[] = [
  "DRAFT",
  "PENDING_REVIEW",
  "CHANGES_REQUESTED",
  "PUBLISHED",
  "REJECTED",
  "ARCHIVED",
];

function isStatus(value: unknown): value is BlogPostStatus {
  return STATUSES.some((status) => status === value);
}

const MB = 1024 * 1024;
const mb = (bytes: number) => `${(bytes / MB).toFixed(1)} MB`;

/** "My posts" (G3): the author's posts by status, the editors' notes and the quota usage. */
export default async function MyPostsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/profile/posts">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const rawStatus = (await searchParams).status;
  const status = isStatus(rawStatus) ? rawStatus : undefined;
  const t = await getTranslations({ locale, namespace: "myPosts" });
  const [posts, usage] = await Promise.all([listOwnPosts(user.id, status), authorUsage(user.id)]);
  const of = (used: number | string, limit: number | string) => t("quota.of", { used, limit });

  return (
    <>
      <SettingsBlock title={t("title")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label={t("filterLabel")} className="-mx-1 overflow-x-auto px-1">
            <ul className="flex gap-1 text-sm">
              {[undefined, ...STATUSES].map((item) => {
                const active = item === status;
                return (
                  <li key={item ?? "all"} className="shrink-0">
                    <Link
                      href={
                        item
                          ? { pathname: "/profile/posts", query: { status: item } }
                          : "/profile/posts"
                      }
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "inline-flex rounded-md px-2 py-1 whitespace-nowrap",
                        active
                          ? "bg-accent font-medium text-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {item ? t(`status.${item}`) : t("all")}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <Link href="/profile/posts/new" className={buttonVariants({ size: "sm" })}>
            <Plus aria-hidden className="mr-1 h-4 w-4" />
            {t("new")}
          </Link>
        </div>

        {posts.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {status ? t("emptyFiltered") : t("empty")}
          </p>
        ) : (
          <ul className="divide-y divide-border/60" data-testid="my-posts">
            {posts.map((post) => {
              const title = (post.language === "EN" ? post.titleEn : post.titleTr) || t("untitled");
              const revision = post.revisions[0];
              const note = revision?.reviewNote ?? post.reviewNote;
              return (
                <li key={post.id} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      className="min-w-0 font-medium break-words"
                      lang={post.language === "EN" ? "en" : "tr"}
                    >
                      {title}
                    </h3>
                    <Badge variant="outline">{t(`status.${post.status}`)}</Badge>
                    {revision && post.status === "PUBLISHED" && revision.status !== "APPROVED" && (
                      <Badge variant="secondary">
                        {t("revision", {
                          number: revision.number,
                          status: t(`status.${revision.status}`),
                        })}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("updated", { date: formatDate(post.updatedAt, locale) })}
                  </p>
                  {note && (
                    <p className="rounded-md border border-border/60 bg-muted/40 p-2 text-sm">
                      <span className="font-medium">{t("reviewNote")}: </span>
                      {note}
                    </p>
                  )}
                  <PostRowActions postId={post.id} title={title} status={post.status} />
                </li>
              );
            })}
          </ul>
        )}
      </SettingsBlock>

      <SettingsBlock title={t("quota.title")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <UsageMeter
            label={t("quota.postsToday")}
            used={usage.postsToday}
            limit={usage.limits.dailyPostSubmissions}
            display={of(usage.postsToday, usage.limits.dailyPostSubmissions)}
          />
          <UsageMeter
            label={t("quota.revisionsToday")}
            used={usage.revisionsToday}
            limit={usage.limits.dailyRevisionSubmissions}
            display={of(usage.revisionsToday, usage.limits.dailyRevisionSubmissions)}
          />
          <UsageMeter
            label={t("quota.pending")}
            used={usage.pending}
            limit={usage.limits.maxPendingItems}
            display={of(usage.pending, usage.limits.maxPendingItems)}
          />
          <UsageMeter
            label={t("quota.imagesToday")}
            used={usage.images.imagesToday}
            limit={usage.images.limits.dailyImageCount}
            display={of(usage.images.imagesToday, usage.images.limits.dailyImageCount)}
          />
          <UsageMeter
            label={t("quota.storage")}
            used={usage.images.storedBytes}
            limit={usage.images.limits.storageQuotaBytes}
            display={of(mb(usage.images.storedBytes), mb(usage.images.limits.storageQuotaBytes))}
          />
        </div>
      </SettingsBlock>
    </>
  );
}
