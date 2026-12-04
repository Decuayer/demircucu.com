import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireUserPage } from "@/lib/auth/guards";
import { SettingsBlock } from "@/components/profile/section";
import { DeleteAccountForm } from "@/components/profile/settings-forms";

export default async function DangerSectionPage({ params }: PageProps<"/[locale]/profile/danger">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const t = await getTranslations({ locale, namespace: "profile.danger" });
  const published = await prisma.blogPost.count({
    where: { authorId: user.id, status: { in: ["PUBLISHED", "ARCHIVED"] } },
  });
  return (
    <SettingsBlock title={t("title")} description={t("body")} tone="danger">
      <DeleteAccountForm username={user.username ?? user.email} hasPosts={published > 0} />
    </SettingsBlock>
  );
}
