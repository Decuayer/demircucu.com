import { getTranslations } from "next-intl/server";
import { requireUserPage } from "@/lib/auth/guards";
import { getPublicDisplayName } from "@/lib/users/display-name";
import { usernameCooldown } from "@/lib/users/profile";
import { SettingsBlock } from "@/components/profile/section";
import { AvatarForm, DetailsForm, UsernameForm } from "@/components/profile/profile-forms";

/** Profile section: photo, details and username, each saved on its own. */
export default async function ProfileSectionPage({ params }: PageProps<"/[locale]/profile">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const t = await getTranslations({ locale, namespace: "profile" });
  const { cooldownDays, availableFrom } = await usernameCooldown(user);

  return (
    <>
      <SettingsBlock title={t("avatar.title")}>
        <AvatarForm
          avatarPath={user.avatarPath}
          displayName={getPublicDisplayName(user) ?? user.email}
        />
      </SettingsBlock>
      <SettingsBlock title={t("details.title")}>
        <DetailsForm
          initial={{
            name: user.name ?? "",
            displayNamePreference: user.displayNamePreference,
            bio: user.bio ?? "",
          }}
          username={user.username ?? ""}
        />
      </SettingsBlock>
      {user.username && (
        <SettingsBlock title={t("username.label")}>
          <UsernameForm
            username={user.username}
            availableFrom={availableFrom?.toISOString() ?? null}
            cooldownDays={cooldownDays}
          />
        </SettingsBlock>
      )}
    </>
  );
}
