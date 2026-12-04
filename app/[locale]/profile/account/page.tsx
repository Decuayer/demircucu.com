import { getTranslations } from "next-intl/server";
import { Mail } from "lucide-react";
import { requireUserPage } from "@/lib/auth/guards";
import { enabledOAuthProviders } from "@/lib/auth/providers";
import { SettingsBlock } from "@/components/profile/section";
import { LinkedAccounts, PasswordForm } from "@/components/profile/account-forms";

export default async function AccountSectionPage({
  params,
}: PageProps<"/[locale]/profile/account">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const t = await getTranslations({ locale, namespace: "profile.account" });
  const hasPassword = user.authProviders.includes("email");
  // Providers that are on, plus any the account is still linked to (so it can be removed).
  const providers = enabledOAuthProviders();
  for (const provider of ["google", "linkedin_oidc", "apple"] as const) {
    if (user.authProviders.includes(provider) && !providers.includes(provider))
      providers.push(provider);
  }

  return (
    <>
      <SettingsBlock title={t("title")} description={t("emailHint")}>
        <p className="flex items-center gap-2 text-sm">
          <Mail aria-hidden className="h-4 w-4 text-muted-foreground" />
          <span className="break-all" data-testid="account-email">
            {user.email}
          </span>
        </p>
      </SettingsBlock>
      <SettingsBlock
        title={t("password")}
        description={hasPassword ? t("passwordHint") : t("noPassword")}
      >
        {hasPassword && <PasswordForm />}
      </SettingsBlock>
      <SettingsBlock title={t("linked")} description={t("linkedHint")}>
        <LinkedAccounts
          providers={providers}
          connected={user.authProviders}
          hasPassword={hasPassword}
        />
      </SettingsBlock>
    </>
  );
}
