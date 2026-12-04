// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import {
  documentImages,
  documentSchema,
  documentStats,
  documentText,
  renderDocument,
} from "./content";

beforeAll(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co";
});

const doc = (content: unknown[]) => ({ type: "doc", content });
const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string, marks?: unknown[]) => ({
  type: "text",
  text,
  ...(marks ? { marks } : {}),
});

describe("documentSchema", () => {
  it("accepts the allowed nodes and renders them on the server", () => {
    const parsed = documentSchema.parse(
      doc([
        { type: "heading", attrs: { level: 2 }, content: [t("Başlık")] },
        p(t("Merhaba "), t("dünya", [{ type: "bold" }])),
        { type: "bulletList", content: [{ type: "listItem", content: [p(t("bir"))] }] },
        { type: "codeBlock", attrs: { language: "ts" }, content: [t("const a = 1;")] },
        { type: "blockquote", content: [p(t("alıntı"))] },
      ]),
    );
    const html = renderDocument(parsed);
    expect(html).toContain("<h2>Başlık</h2>");
    expect(html).toContain("<strong>dünya</strong>");
    expect(html).toContain("<li><p>bir</p></li>");
    expect(html).toContain("const a = 1;");
    expect(html).toContain("<blockquote>");
  });

  it.each([
    ["raw HTML node", { type: "html", content: [] }],
    ["iframe", { type: "iframe", attrs: { src: "https://evil.test" } }],
    ["h1", { type: "heading", attrs: { level: 1 }, content: [t("x")] }],
    ["javascript link", p(t("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]))],
    ["external image", { type: "image", attrs: { src: "https://evil.test/x.png" } }],
    ["unknown mark", p(t("x", [{ type: "textStyle", attrs: { color: "red" } }]))],
  ])("refuses a %s", (_, node) => {
    expect(documentSchema.safeParse(doc([node])).success).toBe(false);
  });

  it("refuses documents nested too deeply", () => {
    let node: unknown = p(t("x"));
    for (let i = 0; i < 25; i++) node = { type: "blockquote", content: [node] };
    expect(documentSchema.safeParse(doc([node])).success).toBe(false);
  });

  it("drops attributes outside the allow-list, such as a link target or onclick", () => {
    const parsed = documentSchema.parse(
      doc([
        p(
          t("site", [
            { type: "link", attrs: { href: "https://example.com", target: "_self", onclick: "x" } },
          ]),
        ),
      ]),
    );
    const html = renderDocument(parsed);
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("_self");
  });
});

describe("renderDocument", () => {
  it("makes every link a new-tab, nofollow ugc link", () => {
    const html = renderDocument(
      documentSchema.parse(
        doc([p(t("x", [{ type: "link", attrs: { href: "https://example.com" } }]))]),
      ),
    );
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="nofollow ugc noopener noreferrer"');
  });

  it("stores image paths and renders our public URLs", () => {
    const url =
      "https://project.supabase.co/storage/v1/object/public/media/user-content/u1/abc.webp";
    const parsed = documentSchema.parse(doc([{ type: "image", attrs: { src: url, alt: "Kedi" } }]));
    expect(documentImages(parsed)).toEqual([{ path: "user-content/u1/abc.webp", alt: "Kedi" }]);
    expect(renderDocument(parsed)).toContain(`src="${url}"`);
  });

  it("escapes text, so markup typed as text stays text", () => {
    const html = renderDocument(documentSchema.parse(doc([p(t("<script>alert(1)</script>"))])));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#x3C;script>");
  });
});

describe("document text", () => {
  it("counts plain text, words and reading time", () => {
    const parsed = documentSchema.parse(
      doc([{ type: "heading", attrs: { level: 2 }, content: [t("Bir iki")] }, p(t("üç dört beş"))]),
    );
    expect(documentText(parsed)).toBe("Bir iki\nüç dört beş");
    expect(documentStats(parsed)).toEqual({ words: 5, minutes: 1 });
    expect(documentStats(documentSchema.parse(doc([])))).toEqual({ words: 0, minutes: 1 });
  });
});
