/** Escapes text for HTML element content and quoted attribute values. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** One line for a subject or a label: control characters (CR/LF included) become spaces. */
export function singleLine(value: string, max: number): string {
  const line = value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** Escaped multi-line text with line breaks kept. */
export function escapeMultiline(value: string): string {
  return escapeHtml(value).replace(/\r\n|\r|\n/g, "<br />");
}

/**
 * Minimal document for transactional e-mail. Every interpolated value must already be escaped;
 * styles are inline because mail clients drop `<style>` blocks.
 */
export function emailDocument(input: { lang: string; title: string; body: string }): string {
  return [
    "<!doctype html>",
    `<html lang="${escapeHtml(input.lang)}">`,
    '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" />',
    `<title>${input.title}</title></head>`,
    '<body style="margin:0;padding:24px;background:#ffffff;color:#18181b;',
    "font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;",
    'font-size:15px;line-height:1.6">',
    `<div style="max-width:560px;margin:0 auto">${input.body}</div>`,
    "</body></html>",
  ].join("");
}
