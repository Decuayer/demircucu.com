import { getTranslations } from "next-intl/server";
import { ClipboardCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { adminReviewQueue } from "@/lib/data/admin";
import { reviewQueueSchema } from "@/lib/blog/review";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/admin/page-header";
import { FilterSelect, param, SearchForm } from "@/components/admin/list-controls";

/** Review queue (G3): community posts and revisions waiting for a decision, oldest first. */
export default async function ReviewQueuePage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/blog/review">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminReview" });
  const parsed = reviewQueueSchema.safeParse({
    kind: param(query, "kind"),
    language: param(query, "language"),
    dir: param(query, "dir"),
  });
  const filters = parsed.success ? parsed.data : reviewQueueSchema.parse({});
  const items = await adminReviewQueue(filters);
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Istanbul",
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} icon={ClipboardCheck} />
      <SearchForm label={t("filters")} hideSearch>
        <FilterSelect
          name="kind"
          label={t("kind")}
          value={filters.kind}
          options={(["all", "posts", "revisions"] as const).map((kind) => ({
            value: kind,
            label: t(`kinds.${kind}`),
          }))}
        />
        <FilterSelect
          name="language"
          label={t("language")}
          value={filters.language}
          options={[
            { value: "", label: t("kinds.all") },
            { value: "TR", label: "TR" },
            { value: "EN", label: "EN" },
          ]}
        />
        <FilterSelect
          name="dir"
          label={t("order")}
          value={filters.dir}
          options={[
            { value: "asc", label: t("oldest") },
            { value: "desc", label: t("newest") },
          ]}
        />
      </SearchForm>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul
          className="divide-y divide-border/60 rounded-lg border border-border/60"
          data-testid="review-queue"
        >
          {items.map((item) => (
            <li
              key={`${item.kind}-${item.postId}-${item.revisionNumber ?? 0}`}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/admin/blog/review/${item.postId}`}
                  className="font-medium break-words text-link hover:underline"
                  lang={item.language === "EN" ? "en" : "tr"}
                >
                  {item.title || t("untitled")}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {item.author ?? t("deletedAuthor")} ·{" "}
                  {item.submittedAt ? time.format(item.submittedAt) : "—"}
                </p>
              </div>
              <div className="flex gap-2">
                {item.language && <Badge variant="outline">{item.language}</Badge>}
                <Badge variant={item.kind === "revision" ? "secondary" : "default"}>
                  {item.kind === "revision"
                    ? t("revision", { number: item.revisionNumber ?? 0 })
                    : t("newPost")}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
