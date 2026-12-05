import { Suspense } from "react";
import { PRIVATE_PAGE_METADATA } from "@/lib/seo/metadata";
import { requireUserPage } from "@/lib/auth/guards";
import { Skeleton } from "@/components/ui/skeleton";
import { IdentityCard } from "@/components/profile/identity-card";
import { ProfileNav } from "@/components/profile/profile-nav";
import { ProfileClientShell } from "@/components/profile/client-shell";
import { SectionSkeleton } from "@/components/profile/section";
import { FullMessages } from "@/components/i18n/full-messages";

/** Sign-in and account pages are never indexed. */
export const metadata = PRIVATE_PAGE_METADATA;

async function Identity({ params }: Pick<LayoutProps<"/[locale]/profile">, "params">) {
  const { locale } = await params;
  return <IdentityCard user={await requireUserPage(locale)} locale={locale} />;
}

function IdentitySkeleton() {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-border/50 p-4 sm:p-6">
      <Skeleton className="h-16 w-16 rounded-full" />
      <div className="space-y-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    </div>
  );
}

/**
 * Account settings (G10): identity card on top, the section menu (left on wide screens, tabs on
 * phones) and the section, each saved on its own.
 */
export default async function ProfileLayout({
  children,
  params,
}: LayoutProps<"/[locale]/profile">) {
  const { locale } = await params;
  return (
    <FullMessages locale={locale}>
      <div className="container mx-auto max-w-5xl space-y-6 px-4 py-10 md:px-6 md:py-16">
        <Suspense fallback={<IdentitySkeleton />}>
          <Identity params={params} />
        </Suspense>
        <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
          <ProfileNav />
          <ProfileClientShell>
            <Suspense fallback={<SectionSkeleton />}>{children}</Suspense>
          </ProfileClientShell>
        </div>
      </div>
    </FullMessages>
  );
}
