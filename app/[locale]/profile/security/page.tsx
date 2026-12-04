import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/auth/guards";
import { SettingsBlock } from "@/components/profile/section";
import { SignOutOthersButton } from "@/components/profile/settings-forms";

export default async function SecuritySectionPage({
  params,
}: PageProps<"/[locale]/profile/security">) {
  const { locale } = await params;
  await requireUserPage(locale);
  const t = await getTranslations({ locale, namespace: "profile.security" });
  return (
    <SettingsBlock title={t("title")} description={t("othersHint")}>
      <SignOutOthersButton />
    </SettingsBlock>
  );
}
