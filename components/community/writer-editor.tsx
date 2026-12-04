"use client";

import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Heading4,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo,
  SquareCode,
  Strikethrough,
  Tags,
  Undo,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mediaUrl } from "@/lib/media/url";
import { ImagePicker } from "./image-picker";

/**
 * The community editor (G3): TipTap with the restricted set the server accepts
 * (lib/blog/content.ts): headings 2-4, paragraphs, lists, quotes, code, links (https / mailto),
 * the author's own images with alternative text, rules. No raw HTML, iframes or embeds; whatever
 * else is pasted is dropped by the schema, and the server validates again.
 */
export const WRITER_EXTENSIONS = [
  StarterKit.configure({ heading: { levels: [2, 3, 4] }, link: false }),
  Link.configure({
    openOnClick: false,
    autolink: true,
    protocols: ["https", "mailto"],
    HTMLAttributes: { class: "text-link underline", rel: "nofollow ugc noopener" },
  }),
  Image.configure({ allowBase64: false }),
];

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;

/** Stored documents keep storage paths in `src`; the editor shows them through public URLs. */
export function withImageUrls(node: JSONContent): JSONContent {
  const attrs =
    node.type === "image" &&
    typeof node.attrs?.src === "string" &&
    !/^https?:/i.test(node.attrs.src)
      ? { ...node.attrs, src: mediaUrl(node.attrs.src) ?? node.attrs.src }
      : node.attrs;
  return {
    ...node,
    ...(attrs ? { attrs } : {}),
    ...(node.content ? { content: node.content.map(withImageUrls) } : {}),
  };
}

/** Images of a document without alternative text (the checklist). */
export function imagesWithoutAlt(node: JSONContent): number {
  const own = node.type === "image" && !String(node.attrs?.alt ?? "").trim() ? 1 : 0;
  return own + (node.content ?? []).reduce((sum, child) => sum + imagesWithoutAlt(child), 0);
}

export function imageCount(node: JSONContent): number {
  const own = node.type === "image" ? 1 : 0;
  return own + (node.content ?? []).reduce((sum, child) => sum + imageCount(child), 0);
}

interface Tool {
  key: string;
  icon: LucideIcon;
  run: () => void;
  active?: boolean;
  disabled?: boolean;
}

function Toolbar({
  editor,
  onLink,
  onImage,
  onAlt,
}: {
  editor: Editor;
  onLink: () => void;
  onImage: () => void;
  onAlt: () => void;
}) {
  const t = useTranslations("writer.toolbar");
  const ti = useTranslations("writer.image");
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      h4: e.isActive("heading", { level: 4 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      link: e.isActive("link"),
      image: e.isActive("image"),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();
  const tools: Tool[] = [
    {
      key: "h2",
      icon: Heading2,
      run: () => chain().toggleHeading({ level: 2 }).run(),
      active: state.h2,
    },
    {
      key: "h3",
      icon: Heading3,
      run: () => chain().toggleHeading({ level: 3 }).run(),
      active: state.h3,
    },
    {
      key: "h4",
      icon: Heading4,
      run: () => chain().toggleHeading({ level: 4 }).run(),
      active: state.h4,
    },
    { key: "bold", icon: Bold, run: () => chain().toggleBold().run(), active: state.bold },
    { key: "italic", icon: Italic, run: () => chain().toggleItalic().run(), active: state.italic },
    {
      key: "strike",
      icon: Strikethrough,
      run: () => chain().toggleStrike().run(),
      active: state.strike,
    },
    { key: "code", icon: Code, run: () => chain().toggleCode().run(), active: state.code },
    {
      key: "bullet",
      icon: List,
      run: () => chain().toggleBulletList().run(),
      active: state.bullet,
    },
    {
      key: "ordered",
      icon: ListOrdered,
      run: () => chain().toggleOrderedList().run(),
      active: state.ordered,
    },
    { key: "quote", icon: Quote, run: () => chain().toggleBlockquote().run(), active: state.quote },
    {
      key: "codeBlock",
      icon: SquareCode,
      run: () => chain().toggleCodeBlock().run(),
      active: state.codeBlock,
    },
    { key: "link", icon: LinkIcon, run: onLink, active: state.link },
    { key: "image", icon: ImageIcon, run: onImage },
    { key: "rule", icon: Minus, run: () => chain().setHorizontalRule().run() },
    { key: "undo", icon: Undo, run: () => chain().undo().run(), disabled: !state.undo },
    { key: "redo", icon: Redo, run: () => chain().redo().run(), disabled: !state.redo },
  ];
  return (
    <div
      role="toolbar"
      aria-label={t("label")}
      data-tour="toolbar"
      className="flex flex-wrap gap-1 border-b border-border/60 p-2"
    >
      {tools.map((tool) => (
        <Button
          key={tool.key}
          type="button"
          size="icon"
          variant={tool.active ? "secondary" : "ghost"}
          aria-label={t(tool.key)}
          aria-pressed={tool.active === undefined ? undefined : tool.active}
          title={t(tool.key)}
          disabled={tool.disabled}
          onClick={tool.run}
          className="h-9 w-9"
        >
          <tool.icon aria-hidden className="h-4 w-4" />
        </Button>
      ))}
      {state.image && (
        <Button type="button" size="sm" variant="outline" onClick={onAlt} className="h-9">
          <Tags aria-hidden className="mr-1 h-4 w-4" />
          {ti("editAlt")}
        </Button>
      )}
    </div>
  );
}

export function WriterEditor({
  initial,
  onChange,
  editable,
  label,
  placeholder,
}: {
  initial: JSONContent;
  onChange: (doc: JSONContent, text: string, html: string) => void;
  editable: boolean;
  label: string;
  placeholder: string;
}) {
  const t = useTranslations("writer");
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [picker, setPicker] = useState(false);
  const [alt, setAlt] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [...WRITER_EXTENSIONS, Placeholder.configure({ placeholder })],
    content: withImageUrls(initial),
    editable,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        class: "prose prose-neutral dark:prose-invert min-h-80 max-w-none p-4 focus:outline-none",
        "data-tour": "content",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getJSON(), e.getText(), e.getHTML()),
  });

  if (!editor) return <div className="min-h-80 rounded-lg border border-border/60" aria-hidden />;

  const openLink = () => {
    setLinkError(false);
    const href = editor.getAttributes("link").href;
    setLinkUrl(typeof href === "string" ? href : "");
  };
  const applyLink = () => {
    const url = (linkUrl ?? "").trim();
    if (!url) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkUrl(null);
      return;
    }
    if (!SAFE_HREF.test(url)) {
      setLinkError(true);
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    setLinkUrl(null);
  };
  const openAlt = () => {
    const current = editor.getAttributes("image").alt;
    setAlt(typeof current === "string" ? current : "");
  };

  return (
    <div className="overflow-hidden rounded-lg border border-border/60 bg-background">
      {editable && (
        <Toolbar
          editor={editor}
          onLink={openLink}
          onImage={() => setPicker(true)}
          onAlt={openAlt}
        />
      )}
      <EditorContent editor={editor} />

      <Dialog open={linkUrl !== null} onOpenChange={(open) => !open && setLinkUrl(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("link.title")}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              applyLink();
            }}
          >
            <Label htmlFor="writer-link">{t("link.url")}</Label>
            <Input
              id="writer-link"
              type="url"
              inputMode="url"
              value={linkUrl ?? ""}
              onChange={(event) => setLinkUrl(event.target.value)}
              aria-invalid={linkError || undefined}
              aria-describedby={linkError ? "writer-link-error" : undefined}
              placeholder={t("link.placeholder")}
            />
            {linkError && (
              <p id="writer-link-error" className="text-xs text-destructive">
                {t("link.invalid")}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  editor.chain().focus().extendMarkRange("link").unsetLink().run();
                  setLinkUrl(null);
                }}
              >
                {t("link.remove")}
              </Button>
              <Button type="submit">{t("link.apply")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={alt !== null} onOpenChange={(open) => !open && setAlt(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("image.editAlt")}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              editor
                .chain()
                .focus()
                .updateAttributes("image", { alt: (alt ?? "").trim() })
                .run();
              setAlt(null);
            }}
          >
            <Label htmlFor="writer-alt">{t("image.alt")}</Label>
            <Input
              id="writer-alt"
              value={alt ?? ""}
              maxLength={300}
              onChange={(event) => setAlt(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("image.altHint")}</p>
            <div className="flex justify-end">
              <Button type="submit">{t("link.apply")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ImagePicker
        open={picker}
        onOpenChange={setPicker}
        requireAlt
        title={t("image.title")}
        onPick={({ path, alt: text }) =>
          editor
            .chain()
            .focus()
            .setImage({ src: mediaUrl(path) ?? path, alt: text })
            .run()
        }
      />
    </div>
  );
}
