import { Suspense } from "react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { PageSpinner } from "@/components/layout/page-spinner";
import { PRIVATE_PAGE_METADATA } from "@/lib/seo/metadata";
import { ROLE_PERMISSIONS } from "@/lib/auth/permissions";
import { FullMessages } from "@/components/i18n/full-messages";
import AdminClientLayout from "./client-layout";

export const metadata = PRIVATE_PAGE_METADATA;

async function AdminGate({ children, params }: LayoutProps<"/[locale]/admin">) {
  const { locale } = await params;
  const user = await requirePermissionPage(locale, "admin.access");
  return (
    <FullMessages locale={locale}>
      <AdminClientLayout permissions={ROLE_PERMISSIONS[user.role]}>{children}</AdminClientLayout>
    </FullMessages>
  );
}

/**
 * Admin pages always render per request. The gate redirects visitors without `admin.access`;
 * every admin read (lib/data/admin.ts) and action checks its own permission again.
 */
export default function AdminLayout(props: LayoutProps<"/[locale]/admin">) {
  return (
    <Suspense fallback={<PageSpinner />}>
      <AdminGate {...props} />
    </Suspense>
  );
}
