import { getTranslations } from "next-intl/server";
import { ScrollText } from "lucide-react";
import { adminListAudit } from "@/lib/data/admin";
import { auditQuerySchema } from "@/lib/audit/query";
import { AUDIT_TARGETS } from "@/lib/audit/actions";
import { PageHeader } from "@/components/admin/page-header";
import { AuditTable } from "@/components/admin/audit-table";
import { FilterSelect, Pagination, param, SearchForm } from "@/components/admin/list-controls";

const AREAS = [
  "auth.",
  "user.",
  "blog_post.",
  "comment.",
  "contact_message.",
  "media.",
  "settings.",
  "notification.",
  "system.",
  "tag.",
  "project.",
  "experience.",
];

/** The audit log viewer (G7): read-only, filtered on indexed columns, newest first. */
export default async function AuditPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/audit">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminAudit" });
  const parsed = auditQuerySchema.safeParse({
    area: param(query, "area"),
    actorId: param(query, "actorId"),
    targetType: param(query, "targetType"),
    targetId: param(query, "targetId"),
    outcome: param(query, "outcome"),
    from: param(query, "from"),
    to: param(query, "to"),
    page: param(query, "page"),
  });
  const filters = parsed.success ? parsed.data : auditQuerySchema.parse({});
  const { rows, total, page, pageSize } = await adminListAudit(filters);
  const input = "block h-9 rounded-md border border-input bg-background px-2 text-sm";
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} icon={ScrollText} />
      <SearchForm label={t("filters")} hideSearch>
        <FilterSelect
          name="area"
          label={t("area")}
          value={filters.area}
          options={[
            { value: "", label: t("all") },
            ...AREAS.map((area) => ({ value: area, label: area.slice(0, -1) })),
          ]}
        />
        <FilterSelect
          name="outcome"
          label={t("outcome")}
          value={filters.outcome}
          options={[
            { value: "", label: t("all") },
            ...(["SUCCESS", "FAILURE", "DENIED"] as const).map((outcome) => ({
              value: outcome,
              label: t(`outcomes.${outcome}`),
            })),
          ]}
        />
        <FilterSelect
          name="targetType"
          label={t("targetType")}
          value={filters.targetType}
          options={[
            { value: "", label: t("all") },
            ...AUDIT_TARGETS.map((target) => ({ value: target, label: target })),
          ]}
        />
        <div className="space-y-1">
          <label htmlFor="audit-target" className="text-sm font-medium">
            {t("targetId")}
          </label>
          <input
            id="audit-target"
            name="targetId"
            defaultValue={filters.targetId}
            className={input}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-actor" className="text-sm font-medium">
            {t("actorId")}
          </label>
          <input id="audit-actor" name="actorId" defaultValue={filters.actorId} className={input} />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-from" className="text-sm font-medium">
            {t("from")}
          </label>
          <input
            id="audit-from"
            name="from"
            type="date"
            defaultValue={param(query, "from")}
            className={input}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="audit-to" className="text-sm font-medium">
            {t("to")}
          </label>
          <input
            id="audit-to"
            name="to"
            type="date"
            defaultValue={param(query, "to")}
            className={input}
          />
        </div>
      </SearchForm>
      <AuditTable rows={rows} locale={locale} caption={t("title")} />
      <Pagination
        pathname="/admin/audit"
        query={query}
        page={page}
        pageSize={pageSize}
        total={total}
      />
    </div>
  );
}
