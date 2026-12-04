import { getTranslations } from "next-intl/server";
import { Bell } from "lucide-react";
import { adminNotificationChannels } from "@/lib/data/admin";
import { PageHeader } from "@/components/admin/page-header";
import { NotificationsNav } from "@/components/admin/notifications/sub-nav";
import { ChannelForm } from "@/components/admin/notifications/channels";

export default async function NotificationChannelsPage({
  params,
}: PageProps<"/[locale]/admin/notifications/channels">) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "adminNotifications" });
  const views = await adminNotificationChannels();
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("channelsDescription")} icon={Bell} />
      <NotificationsNav current="channels" canManage />
      {views.map((view) => (
        <ChannelForm key={view.channel} view={view} />
      ))}
    </div>
  );
}
