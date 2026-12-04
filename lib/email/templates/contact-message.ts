import { formatDate } from "@/lib/format-date";
import { emailDocument, escapeHtml, escapeMultiline, singleLine } from "../html";
import { emailTranslator, type EmailLocale } from "../translator";

export interface ContactMessageEmailInput {
  name: string;
  email: string;
  subject: string | null;
  message: string;
  receivedAt: Date;
  /** Absolute URL of the admin messages page. */
  adminUrl: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** Notice to the admins about a new contact form message. Every visitor value is escaped. */
export function contactMessageEmail(
  input: ContactMessageEmailInput,
  locale: EmailLocale,
): RenderedEmail {
  const t = emailTranslator(locale);
  const name = singleLine(input.name, 100);
  const topic = input.subject ? singleLine(input.subject, 150) : t("contactMessage.noSubject");
  const received = formatDate(input.receivedAt, locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const subject = singleLine(t("contactMessage.subject", { name, topic }), 200);
  const fields: [string, string][] = [
    [t("contactMessage.from"), `${name} <${input.email}>`],
    [t("contactMessage.topic"), topic],
    [t("contactMessage.received"), received],
  ];

  const text = [
    t("contactMessage.intro"),
    "",
    ...fields.map(([label, value]) => `${label}: ${value}`),
    "",
    input.message,
    "",
    `${t("contactMessage.open")}: ${input.adminUrl}`,
    "",
    t("contactMessage.replyHint"),
    t("footer"),
  ].join("\n");

  const rows = fields
    .map(
      ([label, value]) =>
        `<tr><td style="padding:2px 12px 2px 0;color:#52525b;vertical-align:top">${escapeHtml(label)}</td>` +
        `<td style="padding:2px 0">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const body = [
    `<p>${escapeHtml(t("contactMessage.intro"))}</p>`,
    `<table role="presentation" style="border-collapse:collapse">${rows}</table>`,
    '<blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid #7c3aed;background:#f4f4f5">',
    escapeMultiline(input.message),
    "</blockquote>",
    `<p><a href="${escapeHtml(input.adminUrl)}" style="color:#6d28d9">${escapeHtml(t("contactMessage.open"))}</a></p>`,
    `<p style="color:#52525b">${escapeHtml(t("contactMessage.replyHint"))}</p>`,
    `<p style="color:#71717a;font-size:13px">${escapeHtml(t("footer"))}</p>`,
  ].join("");

  return { subject, text, html: emailDocument({ lang: locale, title: escapeHtml(subject), body }) };
}
