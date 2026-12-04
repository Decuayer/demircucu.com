import { createTranslator } from "next-intl";
import tr from "@/messages/tr.json";
import en from "@/messages/en.json";
import { isEventType } from "./catalog";

/**
 * Title and summary of an event in a language: `notifications.events.<subject>.<verb>` (the
 * event key's dot is a level in messages/*.json, so every key is checked by the compiler).
 */
export function eventTexts(
  type: string,
  locale: "tr" | "en",
  params: Record<string, string | number>,
): { title: string; summary: string } {
  if (!isEventType(type)) return { title: type, summary: type };
  const t = createTranslator({
    locale,
    messages: locale === "tr" ? tr : en,
    namespace: "notifications.events",
  });
  return { title: t(`${type}.title`, params), summary: t(`${type}.summary`, params) };
}
