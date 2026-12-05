import { FullMessages } from "@/components/i18n/full-messages";

/** The onboarding form uses account texts (profile, auth) beyond the public set. */
export default async function OnboardingLayout({
  children,
  params,
}: LayoutProps<"/[locale]/onboarding">) {
  const { locale } = await params;
  return <FullMessages locale={locale}>{children}</FullMessages>;
}
