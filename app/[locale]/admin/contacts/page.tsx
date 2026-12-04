import { getTranslations } from "next-intl/server";
import { Mail } from "lucide-react";
import { adminSearchMessages } from "@/lib/data/admin";
import { messageListSchema } from "@/lib/admin/moderation";
import { PageHeader } from "@/components/admin/page-header";
import { FilterSelect, Pagination, param, SearchForm } from "@/components/admin/list-controls";
import AdminContactsClient from "./client";

/** Contact messages (G5): search in name, e-mail, subject and text; read and archive filters. */
export default async function AdminContactsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/contacts">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminModeration" });
  const parsed = messageListSchema.safeParse({
    q: param(query, "q"),
    read: param(query, "read"),
    archived: param(query, "archived") ?? "active",
    dir: param(query, "dir"),
    page: param(query, "page"),
  });
  const filters = parsed.success ? parsed.data : messageListSchema.parse({ archived: "active" });
  const { rows, total, page, pageSize } = await adminSearchMessages(filters);
  return (
    <div className="space-y-6">
      <PageHeader title={t("messagesTitle")} icon={Mail} />
      <SearchForm label={t("messagesSearch")} q={filters.q}>
        <FilterSelect
          name="read"
          label={t("readState")}
          value={filters.read}
          options={[
            { value: "", label: t("all") },
            { value: "unread", label: t("unread") },
            { value: "read", label: t("read") },
          ]}
        />
        <FilterSelect
          name="archived"
          label={t("archive")}
          value={filters.archived}
          options={[
            { value: "active", label: t("active") },
            { value: "archived", label: t("archived") },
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
      <AdminContactsClient messages={rows} />
      <Pagination
        pathname="/admin/contacts"
        query={query}
        page={page}
        pageSize={pageSize}
        total={total}
      />
    </div>
  );
}
