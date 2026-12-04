"use client";

import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { BulkBar, useSelection } from "@/components/admin/bulk";
import { bulkModerateComments } from "@/app/actions/admin-users";
import { formatDate } from "@/lib/format-date";
import { getPublicDisplayName, type DisplayNameFields } from "@/lib/users/display-name";

export interface ModeratedComment {
  id: string;
  content: string;
  hidden: boolean;
  createdAt: Date;
  author: DisplayNameFields & { id: string; email: string };
  post: { slug: string; titleTr: string | null; titleEn: string | null };
}

/** Comments of the current page with selection and bulk hide, show and delete (G5). */
export default function AdminCommentsClient({ comments }: { comments: ModeratedComment[] }) {
  const t = useTranslations("adminModeration");
  const locale = useLocale();
  const selection = useSelection(comments.map((comment) => comment.id));
  const run = (action: "hide" | "show" | "delete") => async (ids: string[]) =>
    bulkModerateComments(action, { ids });

  return (
    <div className="space-y-3">
      <BulkBar
        selected={selection.selected}
        onDone={selection.clear}
        selectAll={
          <label className="flex items-center gap-2 px-2 text-sm">
            <input
              type="checkbox"
              checked={selection.all}
              onChange={selection.toggleAll}
              className="accent-primary"
            />
            {t("selectAll")}
          </label>
        }
        actions={[
          { key: "hide", label: t("hide"), run: run("hide") },
          { key: "show", label: t("show"), run: run("show") },
          { key: "delete", label: t("delete"), destructive: true, run: run("delete") },
        ]}
      />
      {comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noComments")}</p>
      ) : (
        <ul
          className="divide-y divide-border/60 rounded-lg border border-border/60"
          data-testid="comment-list"
        >
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3 p-4">
              <input
                type="checkbox"
                aria-label={t("select", {
                  name: getPublicDisplayName(comment.author) ?? comment.author.email,
                })}
                checked={selection.selected.has(comment.id)}
                onChange={() => selection.toggle(comment.id)}
                className="mt-1 accent-primary"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">
                    {getPublicDisplayName(comment.author) ?? comment.author.email}
                  </span>
                  {comment.hidden && <Badge variant="outline">{t("hidden")}</Badge>}
                  <span className="text-xs text-muted-foreground">
                    {formatDate(comment.createdAt, locale)}
                  </span>
                </div>
                <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">
                  {comment.content}
                </p>
                <a
                  href={`/${locale}/blog/${comment.post.slug}`}
                  className="text-xs text-link hover:underline"
                >
                  {(locale === "en" ? comment.post.titleEn : comment.post.titleTr) ||
                    comment.post.slug}
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
