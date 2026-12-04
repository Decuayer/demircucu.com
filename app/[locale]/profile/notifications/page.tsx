import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/auth/guards";
import { blogStatusEmailsEnabled } from "@/lib/users/profile";
import { SettingsBlock } from "@/components/profile/section";
import { StatusEmailsSwitch } from "@/components/profile/settings-forms";

export default async function NotificationsSectionPage({
  params,
}: PageProps<"/[locale]/profile/notifications">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const t = await getTranslations({ locale, namespace: "profile.notifications" });
  return (
    <SettingsBlock title={t("title")}>
      <StatusEmailsSwitch enabled={await blogStatusEmailsEnabled(user.id)} />
    </SettingsBlock>
  );
}
