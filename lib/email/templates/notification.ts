import type { NotificationMessage } from "@/lib/notifications/channels/types";
import { emailDocument, escapeHtml, escapeMultiline, singleLine } from "../html";
import { emailTranslator } from "../translator";

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** One notification as an e-mail (texts already translated by the dispatcher). */
export function notificationEmail(message: NotificationMessage): RenderedEmail {
  const t = emailTranslator(message.locale);
  const subject = singleLine(message.title, 200);
  const details = message.details ?? [];
  const text = [
    message.summary,
    "",
    ...details,
    ...(details.length ? [""] : []),
    `${t("notification.open")}: ${message.link}`,
    "",
    t("notification.preferences"),
    t("footer"),
  ].join("\n");
  const body = [
    `<p>${escapeHtml(message.summary)}</p>`,
    ...details.map((line) => `<p style="color:#3f3f46">${escapeMultiline(line)}</p>`),
    `<p><a href="${escapeHtml(message.link)}" style="color:#6d28d9">${escapeHtml(t("notification.open"))}</a></p>`,
    `<p style="color:#71717a;font-size:13px">${escapeHtml(t("notification.preferences"))}<br />${escapeHtml(t("footer"))}</p>`,
  ].join("");
  return {
    subject,
    text,
    html: emailDocument({ lang: message.locale, title: escapeHtml(subject), body }),
  };
}

/** Several notifications in one daily e-mail. */
export function digestEmail(
  locale: "tr" | "en",
  items: NotificationMessage[],
  panelLink: string,
): RenderedEmail {
  const t = emailTranslator(locale);
  const subject = singleLine(t("digest.subject", { count: items.length }), 200);
  const text = [
    t("digest.intro"),
    "",
    ...items.map((item) => `- ${item.title}: ${item.link}`),
    "",
    `${t("notification.open")}: ${panelLink}`,
    "",
    t("notification.preferences"),
    t("footer"),
  ].join("\n");
  const list = items
    .map(
      (item) =>
        `<li><a href="${escapeHtml(item.link)}" style="color:#6d28d9">${escapeHtml(item.title)}</a><br /><span style="color:#52525b">${escapeHtml(item.summary)}</span></li>`,
    )
    .join("");
  const body = [
    `<p>${escapeHtml(t("digest.intro"))}</p>`,
    `<ul style="padding-left:20px">${list}</ul>`,
    `<p style="color:#71717a;font-size:13px">${escapeHtml(t("notification.preferences"))}<br />${escapeHtml(t("footer"))}</p>`,
  ].join("");
  return { subject, text, html: emailDocument({ lang: locale, title: escapeHtml(subject), body }) };
}
