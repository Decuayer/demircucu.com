"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell } from "lucide-react";
import { Link } from "@/i18n/navigation";

/** Polling interval of the unread count; no realtime infrastructure by design. */
export const BELL_POLL_MS = 60_000;

async function fetchUnread(signal: AbortSignal): Promise<number | null> {
  const response = await fetch("/api/admin/notifications/unread", {
    signal,
    headers: { accept: "application/json" },
  });
  if (!response.ok) return null;
  const body: unknown = await response.json().catch(() => null);
  const unread = typeof body === "object" && body !== null ? Reflect.get(body, "unread") : null;
  return typeof unread === "number" ? unread : null;
}

/**
 * The staff's notification bell: the unread count, polled while the tab is visible (and at once
 * when it becomes visible again), linking to the notification list.
 */
export function NotificationBell() {
  const t = useTranslations("adminNotifications");
  const [unread, setUnread] = useState<number | null>(null);

  useEffect(() => {
    let controller = new AbortController();
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      controller.abort();
      controller = new AbortController();
      fetchUnread(controller.signal)
        .then((count) => {
          if (count !== null) setUnread(count);
        })
        .catch(() => undefined);
    };
    poll();
    const timer = setInterval(poll, BELL_POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      controller.abort();
    };
  }, []);

  const count = unread ?? 0;
  return (
    <Link
      href="/admin/notifications"
      aria-label={count > 0 ? t("bellUnread", { count }) : t("bell")}
      data-testid="notification-bell"
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Bell aria-hidden className="h-5 w-5" />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-semibold text-background"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
