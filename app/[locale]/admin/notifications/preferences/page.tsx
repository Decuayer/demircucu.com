import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { adminNotificationPreferences } from "@/lib/data/admin";
import { getCurrentUser } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/permissions";
import { SECTION_PERMISSION } from "@/lib/notifications/catalog";
import { PageHeader } from "@/components/admin/page-header";
import { NotificationsNav } from "@/components/admin/notifications/sub-nav";
import { PreferenceMatrixForm } from "@/components/admin/notifications/preferences";

export default async function NotificationPreferencesPage({
  params,
}: PageProps<"/[locale]/admin/notifications/preferences">) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "adminNotifications" });
  const [matrix, user] = await Promise.all([adminNotificationPreferences(), getCurrentUser()]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("preferencesDescription")} icon={Bell} />
      <NotificationsNav
        current="preferences"
        canManage={user ? hasPermission(user.role, "notifications.manage") : false}
      />
      {/* Only sections the role receives (a moderator gets no user or system events). */}
      <PreferenceMatrixForm
        matrix={{
          ...matrix,
          sections: matrix.sections.filter(
            (section) =>
              user !== null && hasPermission(user.role, SECTION_PERMISSION[section.section]),
          ),
        }}
      />
    </div>
  );
}
