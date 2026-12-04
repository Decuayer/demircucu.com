import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { UserRoundCheck } from "lucide-react";
import { requireUserPage } from "@/lib/auth/guards";
import { isOnboarded } from "@/lib/auth/account";
import { safeNextPath } from "@/lib/auth/routes";
import { PRIVATE_PAGE_METADATA } from "@/lib/seo/metadata";
import { AuthCard } from "@/components/auth/auth-card";
import { PageSpinner } from "@/components/layout/page-spinner";
import { OnboardingForm, ResumeSession } from "./form";

export const metadata = PRIVATE_PAGE_METADATA;

async function OnboardingContent({
  params,
  searchParams,
}: Pick<PageProps<"/[locale]/onboarding">, "params" | "searchParams">) {
  const { locale } = await params;
  const user = await requireUserPage(locale);
  const rawNext = (await searchParams).next;
  const next = safeNextPath(typeof rawNext === "string" ? rawNext : null, locale);
  // Done already, but the session token missed the claim: fix the token and continue.
  if (isOnboarded(user)) return <ResumeSession next={next} />;
  return (
    <OnboardingForm
      next={next}
      proposedUsername={user.username ?? ""}
      name={user.name ?? ""}
      nameFromProvider={Boolean(user.name)}
      displayNamePreference={user.displayNamePreference}
    />
  );
}

export default async function OnboardingPage({
  params,
  searchParams,
}: PageProps<"/[locale]/onboarding">) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "onboarding" });
  return (
    <AuthCard icon={UserRoundCheck} title={t("title")} description={t("subtitle")}>
      <Suspense fallback={<PageSpinner />}>
        <OnboardingContent params={params} searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
