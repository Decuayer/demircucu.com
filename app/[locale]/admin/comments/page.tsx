import { getTranslations } from "next-intl/server";
import { MessageSquare } from "lucide-react";
import { adminSearchComments } from "@/lib/data/admin";
import { commentListSchema } from "@/lib/admin/moderation";
import { PageHeader } from "@/components/admin/page-header";
import { FilterSelect, Pagination, param, SearchForm } from "@/components/admin/list-controls";
import AdminCommentsClient from "./client";

/** Comment moderation (G5): search in text and author, visibility filter, pages, bulk actions. */
export default async function AdminCommentsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/comments">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminModeration" });
  const parsed = commentListSchema.safeParse({
    q: param(query, "q"),
    status: param(query, "status"),
    dir: param(query, "dir"),
    page: param(query, "page"),
  });
  const filters = parsed.success ? parsed.data : commentListSchema.parse({});
  const { rows, total, page, pageSize } = await adminSearchComments(filters);
  return (
    <div className="space-y-6">
      <PageHeader title={t("commentsTitle")} icon={MessageSquare} />
      <SearchForm label={t("commentsSearch")} q={filters.q}>
        <FilterSelect
          name="status"
          label={t("visibility")}
          value={filters.status}
          options={[
            { value: "", label: t("all") },
            { value: "visible", label: t("visible") },
            { value: "hidden", label: t("hidden") },
          ]}
        />
        <FilterSelect
          name="dir"
          label={t("order")}
          value={filters.dir}
          options={[
            { value: "desc", label: t("newest") },
            { value: "asc", label: t("oldest") },
          ]}
        />
      </SearchForm>
      <AdminCommentsClient comments={rows} />
      <Pagination
        pathname="/admin/comments"
        query={query}
        page={page}
        pageSize={pageSize}
        total={total}
      />
    </div>
  );
}
