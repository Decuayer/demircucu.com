"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationsRead,
} from "@/app/actions/notifications";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { cn } from "@/lib/utils";

export interface InboxItem {
  id: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  count: number;
  link: string;
  readAt: Date | null;
  updatedAt: Date;
  title: string;
  summary: string;
}

const SEVERITY = { INFO: "secondary", WARNING: "outline", CRITICAL: "destructive" } as const;

/** The staff member's notifications: open one (marks it read), mark all read, load more. */
export function Inbox({
  initial,
  nextCursor: firstCursor,
  unreadOnly,
}: {
  initial: InboxItem[];
  nextCursor: string | null;
  unreadOnly: boolean;
}) {
  const t = useTranslations("adminNotifications");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(firstCursor);
  const [pending, startTransition] = useTransition();
  const time = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  const markOne = (id: string) => {
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, readAt: item.readAt ?? new Date() } : item,
      ),
    );
    void markNotificationsRead({ ids: [id] });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={
            unreadOnly
              ? "/admin/notifications"
              : { pathname: "/admin/notifications", query: { unread: "1" } }
          }
          className="text-sm text-link hover:underline"
        >
          {unreadOnly ? t("showAll") : t("showUnread")}
        </Link>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={pending || items.every((item) => item.readAt)}
          onClick={() =>
            startTransition(async () => {
              const res = await markAllNotificationsRead();
              if (res.error) toast.error(errorMessage(res.error));
              else {
                setItems((current) =>
                  current.map((item) => ({ ...item, readAt: item.readAt ?? new Date() })),
                );
                router.refresh();
              }
            })
          }
        >
          {t("markAllRead")}
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul
          className="divide-y divide-border/60 rounded-lg border border-border/60"
          data-testid="notification-list"
        >
          {items.map((item) => (
            <li key={item.id} className={cn("flex gap-3 p-4", !item.readAt && "bg-accent/30")}>
              <span
                aria-hidden
                className={cn(
                  "mt-2 h-2 w-2 shrink-0 rounded-full",
                  item.readAt ? "bg-transparent" : "bg-primary",
                )}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={item.link}
                    onClick={() => markOne(item.id)}
                    className={cn("text-sm hover:underline", !item.readAt && "font-semibold")}
                  >
                    {item.title}
                  </Link>
                  {item.count > 1 && <Badge variant="secondary">×{item.count}</Badge>}
                  {item.severity !== "INFO" && (
                    <Badge variant={SEVERITY[item.severity]}>
                      {t(`severity.${item.severity}`)}
                    </Badge>
                  )}
                  {!item.readAt && <span className="sr-only">{t("unread")}</span>}
                </div>
                <p className="text-sm text-muted-foreground">{item.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {time.format(new Date(item.updatedAt))}
                </p>
              </div>
              {!item.readAt && (
                <Button type="button" size="sm" variant="ghost" onClick={() => markOne(item.id)}>
                  {t("markRead")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const res = await listMyNotifications({ unread: unreadOnly, cursor }, locale);
              if (res.error || !res.items) {
                toast.error(errorMessage(res.error));
                return;
              }
              setItems((current) => [...current, ...(res.items ?? [])]);
              setCursor(res.nextCursor ?? null);
            })
          }
        >
          {t("loadMore")}
        </Button>
      )}
    </div>
  );
}
