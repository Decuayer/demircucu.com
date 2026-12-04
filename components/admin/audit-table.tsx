import type { AuditLog } from "@prisma/client";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";

type Row = AuditLog & { actorLabel?: string | null };

const OUTCOME_VARIANT = {
  SUCCESS: "secondary",
  FAILURE: "outline",
  DENIED: "destructive",
} as const;

function json(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value, null, 2);
}

/**
 * Audit records as a table (the viewer and a user's timeline). Details (changes, metadata,
 * reason, request) open per row; secrets were redacted when the record was written.
 */
export async function AuditTable({
  rows,
  locale,
  caption,
}: {
  rows: Row[];
  locale: string;
  caption: string;
}) {
  const t = await getTranslations({ locale, namespace: "adminAudit" });
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "Europe/Istanbul",
  });
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      className="overflow-x-auto rounded-lg border border-border/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <table className="w-full text-sm" data-testid="audit-table">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="p-3 font-medium">
              {t("time")}
            </th>
            <th scope="col" className="p-3 font-medium">
              {t("actor")}
            </th>
            <th scope="col" className="p-3 font-medium">
              {t("action")}
            </th>
            <th scope="col" className="p-3 font-medium">
              {t("target")}
            </th>
            <th scope="col" className="p-3 font-medium">
              {t("outcome")}
            </th>
            <th scope="col" className="p-3 font-medium">
              {t("details")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 align-top">
          {rows.map((row) => {
            const details = [
              row.reason ? `${t("reason")}: ${row.reason}` : null,
              json(row.changes) ? `${t("changes")}:\n${json(row.changes)}` : null,
              json(row.metadata) ? `${t("metadata")}:\n${json(row.metadata)}` : null,
              row.requestId ? `${t("request")}: ${row.requestId}` : null,
              row.ipAddress ? `IP: ${row.ipAddress}` : null,
              row.userAgent ? `UA: ${row.userAgent}` : null,
            ].filter(Boolean);
            return (
              <tr key={row.id}>
                <td className="p-3 whitespace-nowrap tabular-nums">
                  <time dateTime={row.occurredAt.toISOString()}>{time.format(row.occurredAt)}</time>
                </td>
                <td className="p-3">
                  {row.actorId ? (
                    <Link
                      href={`/admin/users/${row.actorId}`}
                      className="text-link hover:underline"
                    >
                      {row.actorLabel ?? row.actorId}
                    </Link>
                  ) : (
                    <span>{t(`actorTypes.${row.actorType}`)}</span>
                  )}
                  {row.actorRole && (
                    <p className="text-xs text-muted-foreground">{row.actorRole}</p>
                  )}
                </td>
                <td className="p-3 font-mono text-xs break-all">{row.action}</td>
                <td className="p-3 text-xs break-all">
                  {row.targetType === "user" && row.targetId ? (
                    <Link
                      href={`/admin/users/${row.targetId}`}
                      className="text-link hover:underline"
                    >
                      user:{row.targetId}
                    </Link>
                  ) : row.targetType ? (
                    `${row.targetType}:${row.targetId ?? ""}`
                  ) : (
                    "—"
                  )}
                </td>
                <td className="p-3">
                  <Badge variant={OUTCOME_VARIANT[row.outcome]}>
                    {t(`outcomes.${row.outcome}`)}
                  </Badge>
                </td>
                <td className="p-3">
                  {details.length > 0 ? (
                    <details>
                      <summary className="cursor-pointer text-xs text-link">{t("show")}</summary>
                      <pre className="mt-2 max-w-md overflow-x-auto rounded bg-muted/50 p-2 text-xs whitespace-pre-wrap">
                        {details.join("\n\n")}
                      </pre>
                    </details>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
