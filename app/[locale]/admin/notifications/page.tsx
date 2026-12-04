import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { adminMyNotifications } from "@/lib/data/admin";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { PageHeader } from "@/components/admin/page-header";
import { NotificationsNav } from "@/components/admin/notifications/sub-nav";
import { Inbox } from "@/components/admin/notifications/inbox";
import { param } from "@/components/admin/list-controls";

/** The staff member's notifications (G6). */
export default async function NotificationsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/notifications">) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "adminNotifications" });
  const unread = param(query, "unread") === "1";
  const [list, user] = await Promise.all([
    adminMyNotifications(unread, locale === "en" ? "en" : "tr"),
    getCurrentUser(),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} icon={Bell} />
      <NotificationsNav
        current="inbox"
        canManage={user ? hasPermission(user.role, "notifications.manage") : false}
      />
      <Inbox
        key={String(unread)}
        initial={list.items}
        nextCursor={list.nextCursor}
        unreadOnly={unread}
      />
    </div>
  );
}
