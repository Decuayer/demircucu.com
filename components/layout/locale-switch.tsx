"use client";

import { Suspense, useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { getPathname, usePathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/react/use-hydrated";
import { navigateTo } from "@/lib/react/navigate";

type Locale = (typeof routing.locales)[number];
const LOCALES = routing.locales;

/**
 * TR / EN as a sliding two-option control (G8).
 *
 * A radio group rather than a switch: a switch announces an on/off state ("Language, on"), which
 * means nothing for a choice between two named languages; a radio group announces the options
 * and which one is current ("English, radio button, 2 of 2, not checked"). Keyboard as the WAI-ARIA
 * radio group pattern: Tab reaches the current language, arrow keys (and Home/End) move to the
 * other one and select it. Fixed size, so the header never shifts; the thumb slides without
 * animation under prefers-reduced-motion.
 */
function LocaleSwitchView({
  locale,
  onSelect,
  pending = false,
}: {
  locale: Locale;
  onSelect?: (next: Locale) => void;
  pending?: boolean;
}) {
  const t = useTranslations("nav");
  const hydrated = useHydrated();
  const enabled = Boolean(onSelect) && hydrated;
  const index = LOCALES.indexOf(locale);

  const select = (next: Locale) => {
    if (next !== locale) onSelect?.(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    let target: Locale | undefined;
    if (step) target = LOCALES[(index + step + LOCALES.length) % LOCALES.length];
    else if (event.key === "Home") target = LOCALES[0];
    else if (event.key === "End") target = LOCALES[LOCALES.length - 1];
    if (!target) return;
    event.preventDefault();
    const radios = event.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]");
    radios[LOCALES.indexOf(target)]?.focus();
    select(target);
  };

  return (
    <div
      role="radiogroup"
      aria-label={t("language")}
      aria-busy={pending || undefined}
      onKeyDown={enabled ? onKeyDown : undefined}
      data-testid="locale-switch"
      className="relative inline-grid h-8 w-16 shrink-0 grid-cols-2 rounded-full border border-border bg-muted/60 p-1 sm:h-9 sm:w-20"
    >
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-background shadow-sm transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {LOCALES.map((option) => {
        const checked = option === locale;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={t(`languages.${option}`)}
            lang={option}
            tabIndex={checked ? 0 : -1}
            disabled={!enabled}
            onClick={() => select(option)}
            className={cn(
              "relative z-10 rounded-full text-xs font-semibold tracking-wide uppercase transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-default motion-reduce:transition-none",
              checked ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

/** Reads the URL (path, query, hash) to keep the reader on the same page in the other language. */
function ActiveLocaleSwitch() {
  const locale = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);

  // A full load: the root layout changes with the locale, and Next's client router doubled the
  // hash on the way back (#comments#comments). After a client navigation the pathname can carry
  // the hash too: keep one copy only.
  const onSelect = (next: Locale) => {
    const path = pathname.split("#")[0] ?? pathname;
    const query = searchParams.toString();
    setPending(true);
    navigateTo(
      `${getPathname({ href: path, locale: next, forcePrefix: true })}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  };

  return (
    <LocaleSwitchView
      locale={isLocale(locale) ? locale : routing.defaultLocale}
      onSelect={onSelect}
      pending={pending}
    />
  );
}

function isLocale(value: string): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

/** The static fallback shows the current language (disabled) until the URL can be read. */
function StaticLocaleSwitch() {
  const locale = useLocale();
  return <LocaleSwitchView locale={isLocale(locale) ? locale : routing.defaultLocale} />;
}

export function LocaleSwitch() {
  return (
    <Suspense fallback={<StaticLocaleSwitch />}>
      <ActiveLocaleSwitch />
    </Suspense>
  );
}
