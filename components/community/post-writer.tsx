"use client";

import type { JSONContent } from "@tiptap/react";
import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CircleCheck, CircleDashed, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Prose } from "@/components/prose";
import { useUnsavedChanges } from "@/components/admin/unsaved-changes";
import {
  createCommunityDraft,
  saveCommunityDraft,
  savePostRevision,
  submitCommunityPost,
  submitPostRevision,
} from "@/app/actions/community-blog";
import { completeEditorTour } from "@/app/actions/profile";
import { useActionErrorMessage } from "@/lib/actions/use-action-error";
import { mediaUrl } from "@/lib/media/url";
import { cn } from "@/lib/utils";
import { ImagePicker } from "./image-picker";
import { EditorTour } from "./editor-tour";
import { imageCount, imagesWithoutAlt, WriterEditor } from "./writer-editor";

export const MAX_TAGS = 10;
const WORDS_PER_MINUTE = 200;

export interface WriterTag {
  id: string;
  label: string;
}

export interface WriterLimits {
  titleMax: number;
  excerptMax: number;
  contentMax: number;
  imageMax: number;
  autosaveSeconds: number;
}

export type WriterTarget =
  { kind: "new" } | { kind: "post"; id: string } | { kind: "revision"; id: string };

interface Values {
  title: string;
  excerpt: string;
  content: JSONContent;
  coverPath: string | null;
  tagIds: string[];
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: Date; auto: boolean }
  | { kind: "failed" };

function Counter({ id, count, max }: { id: string; count: number; max: number }) {
  const t = useTranslations("writer");
  return (
    <p
      id={id}
      className={cn(
        "text-right text-xs",
        count > max ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {t("count", { count, max })}
    </p>
  );
}

/**
 * The author's editor for a draft or a revision (G3). Saves on its own every few seconds while
 * there are changes (the server enforces the interval too), warns before leaving with unsaved
 * changes, and checks the submission rules before offering "Submit".
 */
export function PostWriter({
  target: initialTarget,
  language: initialLanguage,
  initial,
  editable,
  tags,
  limits,
  tourDone,
}: {
  target: WriterTarget;
  language: "TR" | "EN" | null;
  initial: Values;
  editable: boolean;
  tags: WriterTag[];
  limits: WriterLimits;
  tourDone: boolean;
}) {
  const t = useTranslations("writer");
  const tl = useTranslations("myPosts.language");
  const locale = useLocale();
  const router = useRouter();
  const errorMessage = useActionErrorMessage();
  const [target, setTarget] = useState<WriterTarget>(initialTarget);
  const [language, setLanguage] = useState<"TR" | "EN">(
    initialLanguage ?? (locale === "en" ? "EN" : "TR"),
  );
  const [values, setValues] = useState<Values>(initial);
  const [text, setText] = useState("");
  const [html, setHtml] = useState("");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [coverPicker, setCoverPicker] = useState(false);
  const [tagQuery, setTagQuery] = useState("");
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial));
  const [tourOpen, setTourOpen] = useState(false);
  const [submitting, startSubmit] = useTransition();
  const saving = useRef(false);

  const snapshot = JSON.stringify(values);
  const dirty = snapshot !== savedSnapshot || target.kind === "new";
  const changed = snapshot !== savedSnapshot;
  const { leave } = useUnsavedChanges(editable && changed);

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const images = imageCount(values.content);
  const missingAlt = imagesWithoutAlt(values.content);
  const checks = {
    titleDone: values.title.trim().length > 0,
    excerptDone: values.excerpt.trim().length > 0,
    contentDone: text.trim().length > 0,
    altDone: missingAlt === 0,
    limitsDone:
      values.title.length <= limits.titleMax &&
      values.excerpt.length <= limits.excerptMax &&
      text.length <= limits.contentMax &&
      images <= limits.imageMax,
  };
  const ready = Object.values(checks).every(Boolean);

  // The first visit opens the tour once the editor is on the page.
  useEffect(() => {
    if (tourDone || !editable) return;
    const timer = setTimeout(() => setTourOpen(true), 300);
    return () => clearTimeout(timer);
  }, [tourDone, editable]);

  async function save(autosave: boolean): Promise<WriterTarget | null> {
    if (saving.current) return null;
    saving.current = true;
    const sent = snapshot;
    setSaveState({ kind: "saving" });
    const payload = { ...values, autosave };
    try {
      let next: WriterTarget = target;
      let res: { error?: string; fieldErrors?: unknown };
      if (target.kind === "new") {
        const created = await createCommunityDraft(language, payload);
        res = created;
        if (!created.error && created.id) {
          next = { kind: "post", id: created.id };
          setTarget(next);
          // Same page, new address: a reload or a shared link opens this draft.
          window.history.replaceState(null, "", `/${locale}/profile/posts/${created.id}`);
        }
      } else if (target.kind === "post") {
        res = await saveCommunityDraft(target.id, payload);
      } else {
        res = await savePostRevision(target.id, payload);
      }
      if (res.error) {
        if (res.error === "autosaveTooSoon") {
          setSaveState({ kind: "idle" });
          return null;
        }
        setSaveState({ kind: "failed" });
        if (!autosave) toast.error(errorMessage(res.error));
        return null;
      }
      setSavedSnapshot(sent);
      setSaveState({ kind: "saved", at: new Date(), auto: autosave });
      return next;
    } finally {
      saving.current = false;
    }
  }

  // Autosave: one save a few seconds after the last change (never more often than the server
  // allows; a refused "too soon" save is simply retried by the next change or timer).
  useEffect(() => {
    if (!editable || !changed || saveState.kind === "saving") return;
    const timer = setTimeout(() => void save(true), limits.autosaveSeconds * 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-armed by each change
  }, [snapshot, editable, saveState.kind]);

  const submit = () =>
    startSubmit(async () => {
      const saved = dirty ? await save(false) : target;
      if (!saved || saved.kind === "new") return;
      const res =
        saved.kind === "post"
          ? await submitCommunityPost(saved.id)
          : await submitPostRevision(saved.id);
      if (res.error) {
        toast.error(errorMessage(res.error));
        return;
      }
      toast.success(t("submitted"));
      leave(() => {
        router.push(`/${locale}/profile/posts`);
        router.refresh();
      });
    });

  const finishTour = () => {
    setTourOpen(false);
    if (!tourDone) void completeEditorTour();
  };

  const time = (at: Date) => at.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const status =
    saveState.kind === "saving"
      ? t("saving")
      : saveState.kind === "failed"
        ? t("autosaveFailed")
        : changed
          ? t("unsaved")
          : saveState.kind === "saved"
            ? t(saveState.auto ? "autosaved" : "saved", { time: time(saveState.at) })
            : target.kind === "new"
              ? t("notSavedYet")
              : "";
  const filteredTags = tags.filter((tag) =>
    tag.label.toLocaleLowerCase(locale).includes(tagQuery.toLocaleLowerCase(locale)),
  );
  const coverUrl = mediaUrl(values.coverPath);
  const contentLang = language === "EN" ? "en" : "tr";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setTourOpen(true)}>
          <HelpCircle aria-hidden className="mr-1 h-4 w-4" />
          {t("help")}
        </Button>
      </div>

      {target.kind === "new" && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{tl("label")}</legend>
          <div className="flex gap-4">
            {(["TR", "EN"] as const).map((option) => (
              <label key={option} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="language"
                  value={option}
                  checked={language === option}
                  onChange={() => setLanguage(option)}
                  className="accent-primary"
                />
                {tl(option === "TR" ? "tr" : "en")}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{tl("hint")}</p>
        </fieldset>
      )}

      <div className="space-y-4" data-tour="title">
        <div className="space-y-2">
          <Label htmlFor="post-title">{t("title")}</Label>
          <Input
            id="post-title"
            lang={contentLang}
            value={values.title}
            readOnly={!editable}
            onChange={(event) => setValues({ ...values, title: event.target.value })}
            placeholder={t("titlePlaceholder")}
            aria-describedby="post-title-count"
            className="text-lg"
          />
          <Counter id="post-title-count" count={values.title.length} max={limits.titleMax} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="post-excerpt">{t("excerpt")}</Label>
          <Textarea
            id="post-excerpt"
            lang={contentLang}
            rows={3}
            value={values.excerpt}
            readOnly={!editable}
            onChange={(event) => setValues({ ...values, excerpt: event.target.value })}
            placeholder={t("excerptPlaceholder")}
            aria-describedby="post-excerpt-count"
          />
          <Counter id="post-excerpt-count" count={values.excerpt.length} max={limits.excerptMax} />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium" id="cover-label">
          {t("cover")}
        </p>
        <p className="text-xs text-muted-foreground">{t("coverHint")}</p>
        {coverUrl && (
          <span className="relative block aspect-[2/1] w-full max-w-md overflow-hidden rounded-lg border border-border/60">
            <Image src={coverUrl} alt={t("coverAlt")} fill sizes="448px" className="object-cover" />
          </span>
        )}
        {editable && (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCoverPicker(true)}
              aria-describedby="cover-label"
            >
              {t("coverChoose")}
            </Button>
            {values.coverPath && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setValues({ ...values, coverPath: null })}
              >
                {t("coverRemove")}
              </Button>
            )}
          </div>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("tags")}</legend>
        <p className="text-xs text-muted-foreground">{t("tagsHint", { max: MAX_TAGS })}</p>
        {editable && (
          <Input
            type="search"
            value={tagQuery}
            onChange={(event) => setTagQuery(event.target.value)}
            placeholder={t("tagsSearch")}
            aria-label={t("tagsSearch")}
            className="max-w-xs"
          />
        )}
        <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {filteredTags.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("tagsNone")}</p>
          )}
          {filteredTags.map((tag) => {
            const selected = values.tagIds.includes(tag.id);
            const full = !selected && values.tagIds.length >= MAX_TAGS;
            return (
              <button
                key={tag.id}
                type="button"
                aria-pressed={selected}
                disabled={!editable || full}
                onClick={() =>
                  setValues({
                    ...values,
                    tagIds: selected
                      ? values.tagIds.filter((id) => id !== tag.id)
                      : [...values.tagIds, tag.id],
                  })
                }
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border hover:bg-accent",
                )}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{t("content")}</p>
          <div
            role="tablist"
            aria-label={t("content")}
            className="inline-flex rounded-md border border-border/60 p-1"
          >
            {(["write", "preview"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  "rounded px-3 py-1 text-sm",
                  tab === key
                    ? "bg-accent font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t(key)}
              </button>
            ))}
          </div>
        </div>
        <div className={tab === "write" ? undefined : "hidden"} lang={contentLang}>
          <WriterEditor
            initial={initial.content}
            editable={editable}
            label={t("content")}
            placeholder={t("contentPlaceholder")}
            onChange={(content, plain, rendered) => {
              setValues((current) => ({ ...current, content }));
              setText(plain);
              setHtml(rendered);
            }}
          />
        </div>
        {tab === "preview" &&
          (text.trim() ? (
            <div className="rounded-lg border border-border/60 p-4" data-testid="writer-preview">
              <Prose html={html} lang={contentLang} />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p>
          ))}
        <p className="text-xs text-muted-foreground">
          {t("stats", { words, minutes: Math.max(1, Math.round(words / WORDS_PER_MINUTE)) })} ·{" "}
          {t("images", { count: images, max: limits.imageMax })}
        </p>
      </div>

      {editable && (
        <section
          aria-labelledby="checklist-title"
          className="space-y-2 rounded-lg border border-border/60 p-4"
        >
          <h3 id="checklist-title" className="text-sm font-semibold">
            {t("checklist.title")}
          </h3>
          <ul className="space-y-1 text-sm" data-testid="writer-checklist">
            {(Object.keys(checks) as (keyof typeof checks)[]).map((key) => (
              <li
                key={key}
                className={cn(
                  "flex items-center gap-2",
                  checks[key] ? "text-success" : "text-muted-foreground",
                )}
              >
                {checks[key] ? (
                  <CircleCheck aria-hidden className="h-4 w-4" />
                ) : (
                  <CircleDashed aria-hidden className="h-4 w-4" />
                )}
                <span>{t(`checklist.${key}`)}</span>
                <span className="sr-only">{checks[key] ? "✓" : "—"}</span>
              </li>
            ))}
          </ul>
          {missingAlt > 0 && (
            <p className="text-xs text-destructive">
              {t("image.altMissing", { count: missingAlt })}
            </p>
          )}
        </section>
      )}

      {editable && (
        <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-background/95 px-4 py-3 backdrop-blur">
          <p
            role="status"
            aria-live="polite"
            className="text-sm text-muted-foreground"
            data-tour="status"
          >
            {status}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saveState.kind === "saving" || submitting}
              onClick={() => void save(false)}
            >
              {t("save")}
            </Button>
            <Button
              type="button"
              data-tour="submit"
              disabled={!ready || submitting}
              onClick={submit}
            >
              {t("submit")}
            </Button>
          </div>
        </div>
      )}

      <details className="rounded-lg border border-border/60 p-4 text-sm">
        <summary className="cursor-pointer font-medium">{t("guide.title")}</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-muted-foreground">
          {[0, 1, 2, 3, 4].map((index) => (
            <li key={index}>{t(`guide.items.${index}`)}</li>
          ))}
        </ul>
      </details>

      <ImagePicker
        open={coverPicker}
        onOpenChange={setCoverPicker}
        requireAlt={false}
        title={t("cover")}
        onPick={({ path }) => setValues({ ...values, coverPath: path })}
      />
      {editable && <EditorTour open={tourOpen} onFinish={finishTour} />}
    </div>
  );
}
