import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ClipboardCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { adminReviewDetail } from "@/lib/data/admin";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { Badge } from "@/components/ui/badge";
import { Prose } from "@/components/prose";
import { PageHeader } from "@/components/admin/page-header";
import { DiffView } from "@/components/admin/review/diff-view";
import { ReviewActions } from "@/components/admin/review/review-actions";

/**
 * Review of one community post (G3): a new post as it would be published, or an open revision
 * next to the live version with a word diff; the decisions with a note to the author.
 */
export default async function ReviewPage({
  params,
}: PageProps<"/[locale]/admin/blog/review/[id]">) {
  const { locale, id } = await params;
  const detail = await adminReviewDetail(id);
  if (!detail) notFound();
  const user = await getCurrentUser();
  const canManage = user ? hasPermission(user.role, "content.manage") : false;
  const [t, tp] = await Promise.all([
    getTranslations({ locale, namespace: "adminReview" }),
    getTranslations({ locale, namespace: "myPosts" }),
  ]);
  const { post, revision } = detail;
  const lang = post.language === "EN" ? "en" : "tr";
  const reviewingRevision = revision !== null && post.status === "PUBLISHED";

  return (
    <div className="space-y-6">
      <Link
        href="/admin/blog/review"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {t("back")}
      </Link>
      <PageHeader
        title={(reviewingRevision ? revision.title : post.title) || t("untitled")}
        icon={ClipboardCheck}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="outline">{tp(`status.${post.status}`)}</Badge>
        {reviewingRevision && (
          <Badge variant="secondary">
            {t("revision", { number: revision.number })}: {tp(`status.${revision.status}`)}
          </Badge>
        )}
        <Badge variant="outline">{post.language}</Badge>
        <span className="text-muted-foreground">
          {post.author ? (
            <Link href={`/admin/users/${post.author.id}`} className="text-link hover:underline">
              {post.author.label}
            </Link>
          ) : (
            t("deletedAuthor")
          )}
        </span>
        {post.status === "PUBLISHED" && (
          <Link href={`/blog/${post.slug}`} className="text-link hover:underline">
            {t("viewLive")}
          </Link>
        )}
        {canManage && (
          <Link href={`/admin/blog/${post.id}/edit`} className="text-link hover:underline">
            {t("editFull")}
          </Link>
        )}
      </div>
      {post.tags.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {t("tags")}: {post.tags.join(", ")}
        </p>
      )}
      {(reviewingRevision ? revision.reviewNote : post.reviewNote) && (
        <p className="rounded-md border border-border/60 bg-muted/40 p-3 text-sm">
          <span className="font-medium">{t("lastNote")}: </span>
          {reviewingRevision ? revision.reviewNote : post.reviewNote}
        </p>
      )}

      <section className="space-y-3 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6">
        <h2 className="text-lg font-semibold">{t("decision")}</h2>
        <ReviewActions
          target={
            reviewingRevision
              ? { kind: "revision", id: revision.id, status: revision.status }
              : { kind: "post", id: post.id, status: post.status }
          }
          canManage={canManage}
          title={post.title}
        />
      </section>

      {reviewingRevision ? (
        <section
          className="space-y-4 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6"
          data-testid="review-diff"
        >
          <h2 className="text-lg font-semibold">{t("changes")}</h2>
          <p className="text-xs text-muted-foreground">{t("diffLegend")}</p>
          <DiffView parts={revision.diff.title} label={t("fields.title")} lang={lang} />
          <DiffView parts={revision.diff.excerpt} label={t("fields.excerpt")} lang={lang} />
          <DiffView parts={revision.diff.content} label={t("fields.content")} lang={lang} />
          {revision.coverChanged && <p className="text-sm">{t("coverChanged")}</p>}
          <details className="rounded-md border border-border/60 p-3">
            <summary className="cursor-pointer text-sm font-medium">{t("revisionPreview")}</summary>
            <Prose html={revision.html} lang={lang} className="mt-3" />
          </details>
        </section>
      ) : (
        <section className="space-y-3 rounded-xl border border-border/50 bg-card/50 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{t("content")}</h2>
          <p className="text-sm text-muted-foreground" lang={lang}>
            {post.excerpt}
          </p>
          <Prose html={post.html} lang={lang} />
        </section>
      )}
    </div>
  );
}
