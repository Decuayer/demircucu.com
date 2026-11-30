import { hasLocale } from "next-intl";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";

export type SiteLocale = (typeof routing.locales)[number];

/**
 * The `[locale]` param as a site locale, or a 404. Paths with a dot (`/favicon.ico`, `/llms.txt`)
 * skip the proxy and reach `[locale]` as they are; locale-aware string functions throw on such a
 * "language tag", which turned every browser's favicon request into a 500.
 */
export function requireLocale(locale: string): SiteLocale {
  if (!hasLocale(routing.locales, locale)) notFound();
  return locale;
}
