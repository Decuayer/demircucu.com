import type { Metadata } from "next";
import { Suspense } from "react";
import { NextIntlClientProvider, hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import "../globals.css";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { pickMessages, PUBLIC_CLIENT_NAMESPACES } from "@/lib/i18n/client-messages";
import { Geist, Geist_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import Header from "@/components/layout/header";
import Footer from "@/components/layout/footer";
import { Analytics } from "@/components/analytics/tracker";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { getCurrentYear, getSiteSettings } from "@/lib/data/settings";
import { getAppUrl } from "@/lib/env/app-url";

// latin-ext carries the Turkish letters (ğ, ş, ı, İ). Optional: Geist is used only if it is ready
// within the first ~100 ms (Sans is preloaded, so usually it is); otherwise that page view keeps
// the system font and nothing reflows. With "swap", a late Geist reflowed long articles on devices
// without Arial, the font Next sizes its fallback to (Lighthouse CLS ~0.25 on Linux). The next
// page view finds Geist in the cache. Mono appears only in code blocks, so it is not preloaded.
const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
  display: "optional",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
  display: "optional",
  preload: false,
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const [settings, t] = await Promise.all([
    getSiteSettings(),
    getTranslations({ locale, namespace: "meta" }),
  ]);

  const title =
    (locale === "tr" ? settings?.siteTitleTr : settings?.siteTitleEn) || t("defaultTitle");
  const description =
    (locale === "tr" ? settings?.siteDescriptionTr : settings?.siteDescriptionEn) ||
    t("defaultDescription");

  return {
    title: { default: title, template: `%s | ${title}` },
    description,
    metadataBase: getAppUrl(),
    // Defaults for every page; public pages refine them with pageMetadata (lib/seo/metadata.ts).
    openGraph: { siteName: title, type: "website", locale: locale === "tr" ? "tr_TR" : "en_US" },
    twitter: { card: "summary_large_image" },
    icons: {
      icon: settings?.faviconUrl || "/favicon.ico",
      apple: settings?.faviconUrl || "/favicon.ico",
    },
  };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [messages, settings, year] = await Promise.all([
    import(`@/messages/${locale}.json`).then((module) => module.default),
    getSiteSettings(),
    getCurrentYear(),
  ]);

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // next-themes sets the theme class before hydration.
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <ThemeProvider>
          <NextIntlClientProvider
            locale={locale}
            messages={pickMessages(messages, PUBLIC_CLIENT_NAMESPACES)}
          >
            <TooltipProvider>
              <Header />
              <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
                {children}
              </main>
              <Footer settings={settings} year={year} />
              <Toaster />
              {/* usePathname suspends on routes with params unknown at build time. */}
              <Suspense fallback={null}>
                <Analytics />
              </Suspense>
            </TooltipProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
