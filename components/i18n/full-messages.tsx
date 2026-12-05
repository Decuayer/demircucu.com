import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";

/**
 * All messages for the client components of an area (admin, account, onboarding); the root
 * layout sends only the public namespaces (lib/i18n/client-messages.ts).
 */
export async function FullMessages({ locale, children }: { locale: string; children: ReactNode }) {
  const messages = (await import(`@/messages/${locale === "en" ? "en" : "tr"}.json`)).default;
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
