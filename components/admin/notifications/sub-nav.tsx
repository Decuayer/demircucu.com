import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "inbox", href: "/admin/notifications", admin: false },
  { key: "preferences", href: "/admin/notifications/preferences", admin: false },
  { key: "channels", href: "/admin/notifications/channels", admin: true },
  { key: "deliveries", href: "/admin/notifications/deliveries", admin: true },
] as const;

/** Sections of the notification centre; channels and the delivery log are for admins. */
export async function NotificationsNav({
  current,
  canManage,
}: {
  current: (typeof TABS)[number]["key"];
  canManage: boolean;
}) {
  const t = await getTranslations("adminNotifications");
  return (
    <nav aria-label={t("sections")} className="-mx-1 overflow-x-auto px-1">
      <ul className="flex gap-1 border-b border-border/60 text-sm">
        {TABS.filter((tab) => canManage || !tab.admin).map((tab) => (
          <li key={tab.key} className="shrink-0">
            <Link
              href={tab.href}
              aria-current={tab.key === current ? "page" : undefined}
              className={cn(
                "inline-flex border-b-2 px-3 py-2 whitespace-nowrap",
                tab.key === current
                  ? "border-primary font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`tabs.${tab.key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
