import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { adminListDeliveries } from "@/lib/data/admin";
import { deliveryQuerySchema } from "@/lib/notifications/inbox";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/admin/page-header";
import { NotificationsNav } from "@/components/admin/notifications/sub-nav";
import { RetryButton } from "@/components/admin/notifications/retry-button";
import { FilterSelect, Pagination, param, SearchForm } from "@/components/admin/list-controls";

const STATUS_VARIANT = {
  SENT: "secondary",
  PENDING: "outline",
  SKIPPED: "outline",
  FAILED: "destructive",
} as const;

/** Delivery log (G6): channel, status, attempts and the last error; failed ones can be retried. */
export default async function DeliveriesPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/notifications/deliveries">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminNotifications" });
  const parsed = deliveryQuerySchema.safeParse({
    channel: param(query, "channel"),
    status: param(query, "status"),
    page: param(query, "page"),
  });
  const filters = parsed.success ? parsed.data : deliveryQuerySchema.parse({});
  const { rows, total, page, pageSize } = await adminListDeliveries(filters);
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Istanbul",
  });
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("deliveriesDescription")} icon={Bell} />
      <NotificationsNav current="deliveries" canManage />
      <SearchForm label={t("deliveryFilters")} hideSearch>
        <FilterSelect
          name="channel"
          label={t("channel")}
          value={filters.channel}
          options={[
            { value: "", label: t("all") },
            ...(["EMAIL", "SMS", "WHATSAPP"] as const).map((channel) => ({
              value: channel,
              label: t(`channelNames.${channel}`),
            })),
          ]}
        />
        <FilterSelect
          name="status"
          label={t("status")}
          value={filters.status}
          options={[
            { value: "", label: t("all") },
            ...(["PENDING", "SENT", "FAILED", "SKIPPED"] as const).map((status) => ({
              value: status,
              label: t(`deliveryStatus.${status}`),
            })),
          ]}
        />
      </SearchForm>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("noDeliveries")}</p>
      ) : (
        <div
          role="region"
          aria-label={t("tabs.deliveries")}
          tabIndex={0}
          className="overflow-x-auto rounded-lg border border-border/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <table className="w-full text-sm" data-testid="delivery-table">
            <caption className="sr-only">{t("tabs.deliveries")}</caption>
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  {t("created")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("event")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("channel")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("status")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("attempts")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  {t("lastError")}
                </th>
                <th scope="col" className="p-3 font-medium">
                  <span className="sr-only">{t("retry")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="p-3 whitespace-nowrap tabular-nums">
                    {time.format(row.createdAt)}
                  </td>
                  <td className="p-3">
                    {t.has(`eventNames.${row.event.type}`)
                      ? t(`eventNames.${row.event.type}`)
                      : row.event.type}
                  </td>
                  <td className="p-3">{t(`channelNames.${row.channel}`)}</td>
                  <td className="p-3">
                    <Badge variant={STATUS_VARIANT[row.status]}>
                      {t(`deliveryStatus.${row.status}`)}
                    </Badge>
                  </td>
                  <td className="p-3 tabular-nums">{row.attempts}</td>
                  <td className="p-3 font-mono text-xs break-all">
                    {row.lastError ?? row.skipReason ?? "—"}
                  </td>
                  <td className="p-3">{row.status === "FAILED" && <RetryButton id={row.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        pathname="/admin/notifications/deliveries"
        query={query}
        page={page}
        pageSize={pageSize}
        total={total}
      />
    </div>
  );
}
