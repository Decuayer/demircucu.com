import "server-only";
import { z } from "zod";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import type { JSONContent } from "@tiptap/core";
import { renderToHTMLString } from "@tiptap/static-renderer/pm/html-string";
import { sanitizeUserHtml } from "@/lib/sanitize/html";
import { isMediaPath, mediaPathFromUrl, mediaUrl } from "@/lib/media/url";

/**
 * Content of community posts (G3): a TipTap document, validated against an allow-list of nodes,
 * marks and attributes, from which the server generates the HTML. HTML from the browser is never
 * accepted. The restricted set: headings (2-4), paragraphs, lists, quotes, code blocks, links,
 * images (own media only, checked by the service), hard breaks and rules. No raw HTML, iframes or
 * embeds. Images are stored as storage paths (`src`), so documents stay valid across hosts.
 */

const MAX_DEPTH = 20;
const MAX_NODES = 5000;

const text = z.string().max(20_000);

const linkMark = z
  .object({
    type: z.literal("link"),
    attrs: z
      .object({
        href: z
          .string()
          .max(2048)
          .refine((href) => /^(https?:|mailto:)/i.test(href), { error: "invalidUrl" }),
      })
      .loose(),
  })
  .transform(({ attrs }) => ({ type: "link" as const, attrs: { href: attrs.href } }));

const simpleMark = z
  .object({ type: z.enum(["bold", "italic", "strike", "code", "underline"]) })
  .transform(({ type }) => ({ type }));

const markSchema = z.union([linkMark, simpleMark]);

/** An image `src`: a path of our bucket, or our public URL of one (turned into the path). */
const imageSrc = z
  .string()
  .max(2048)
  .transform((value, ctx) => {
    const path = isMediaPath(value) ? value : mediaPathFromUrl(value);
    if (!path) {
      ctx.addIssue({ code: "custom", message: "imageNotOwned" });
      return z.NEVER;
    }
    return path;
  });

type JsonPrimitive = string | number | boolean | null;

/** A document node; only JSON values, so it is stored as is in `contentJson`. */
type Node = {
  type: string;
  attrs?: { [key: string]: JsonPrimitive | undefined };
  text?: string;
  marks?: { type: string; attrs?: { [key: string]: JsonPrimitive | undefined } }[];
  content?: Node[];
};

const nodeSchema: z.ZodType<Node> = z.lazy(() =>
  z.union([
    z.object({ type: z.literal("text"), text, marks: z.array(markSchema).max(10).optional() }),
    z.object({
      type: z.literal("heading"),
      attrs: z.object({ level: z.union([z.literal(2), z.literal(3), z.literal(4)]) }),
      content: z.array(nodeSchema).max(500).optional(),
    }),
    z.object({
      type: z.enum(["paragraph", "blockquote", "bulletList", "listItem"]),
      content: z.array(nodeSchema).max(2000).optional(),
    }),
    z.object({
      type: z.literal("orderedList"),
      attrs: z.object({ start: z.number().int().min(0).max(10_000).optional() }).optional(),
      content: z.array(nodeSchema).max(2000).optional(),
    }),
    z.object({
      type: z.literal("codeBlock"),
      attrs: z
        .object({
          language: z
            .string()
            .regex(/^[a-z0-9+#-]{1,20}$/)
            .nullable()
            .optional(),
        })
        .optional(),
      content: z.array(nodeSchema).max(1).optional(),
    }),
    z.object({
      type: z.literal("image"),
      attrs: z.object({
        src: imageSrc,
        alt: z.string().trim().max(300).nullable().optional(),
        title: z.string().trim().max(300).nullable().optional(),
      }),
    }),
    z.object({ type: z.enum(["hardBreak", "horizontalRule"]) }),
  ]),
);

export const documentSchema = z
  .object({ type: z.literal("doc"), content: z.array(nodeSchema).max(5000).default([]) })
  .superRefine((doc, ctx) => {
    let nodes = 0;
    const walk = (list: Node[] | undefined, depth: number) => {
      if (!list) return;
      if (depth > MAX_DEPTH) ctx.addIssue({ code: "custom", message: "tooDeep" });
      for (const node of list) {
        nodes += 1;
        walk(node.content, depth + 1);
      }
    };
    walk(doc.content, 1);
    if (nodes > MAX_NODES) ctx.addIssue({ code: "custom", message: "tooManyNodes" });
  });

export type CommunityDocument = z.output<typeof documentSchema>;

function* walkNodes(list: Node[] | undefined): Generator<Node> {
  for (const node of list ?? []) {
    yield node;
    yield* walkNodes(node.content);
  }
}

/** Plain text of a document (length limits, word count, reading time). */
export function documentText(doc: CommunityDocument): string {
  const parts: string[] = [];
  for (const node of walkNodes(doc.content)) {
    if (node.type === "text" && node.text) parts.push(node.text);
    else if (node.type === "paragraph" || node.type === "heading" || node.type === "hardBreak") {
      parts.push("\n");
    }
  }
  return parts.join("").replace(/\n+/g, "\n").trim();
}

export interface DocumentImage {
  path: string;
  alt: string;
}

export function documentImages(doc: CommunityDocument): DocumentImage[] {
  const images: DocumentImage[] = [];
  for (const node of walkNodes(doc.content)) {
    if (node.type === "image" && typeof node.attrs?.src === "string") {
      const alt = typeof node.attrs.alt === "string" ? node.attrs.alt.trim() : "";
      images.push({ path: node.attrs.src, alt });
    }
  }
  return images;
}

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [2, 3, 4] },
    link: { openOnClick: false, autolink: false },
    // Not part of the allowed set.
    dropcursor: false,
    gapcursor: false,
    trailingNode: false,
  }),
  Image.configure({ inline: false }),
];

/** Our public URLs instead of stored paths, for the renderer. */
function withImageUrls(nodes: Node[] | undefined): JSONContent[] | undefined {
  return nodes?.map((node) => ({
    ...node,
    ...(node.type === "image" && typeof node.attrs?.src === "string"
      ? { attrs: { ...node.attrs, src: mediaUrl(node.attrs.src) ?? "" } }
      : {}),
    content: withImageUrls(node.content),
  }));
}

/** The HTML of a validated document: rendered on the server, then sanitised for user content. */
export function renderDocument(doc: CommunityDocument): string {
  const html = renderToHTMLString({
    content: { type: "doc", content: withImageUrls(doc.content) ?? [] },
    extensions: EXTENSIONS,
  });
  return sanitizeUserHtml(html);
}

/** Words and reading minutes (200 words per minute, at least one). */
export function documentStats(doc: CommunityDocument): { words: number; minutes: number } {
  const words = documentText(doc).split(/\s+/).filter(Boolean).length;
  return { words, minutes: Math.max(1, Math.ceil(words / 200)) };
}
