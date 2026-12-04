import { createTranslator } from "next-intl";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";

const MESSAGES = { tr, en } as const;

export type EmailLocale = keyof typeof MESSAGES;

/**
 * Translator for e-mail texts (`emails.*` in messages/*.json). E-mails are rendered outside a
 * page request (after the response, from cron jobs), so the locale is always explicit.
 */
export function emailTranslator(locale: EmailLocale) {
  return createTranslator({ locale, messages: MESSAGES[locale], namespace: "emails" });
}
