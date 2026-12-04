import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { tagLabel } from "@/lib/tags/view";
import { editorLimits, selectableTags } from "@/lib/blog/author";

/** Tags (labels in the page language) and limits every editor page needs. */
export async function writerData(locale: string) {
  const [tags, limits] = await Promise.all([selectableTags(), editorLimits()]);
  return { tags: tags.map((tag) => ({ id: tag.id, label: tagLabel(tag, locale) })), limits };
}

export async function WriterHeader({
  locale,
  title,
  children,
}: {
  locale: string;
  /** The post's own title (the block's heading names the page). */
  title?: string;
  children?: ReactNode;
}) {
  const t = await getTranslations({ locale, namespace: "writer" });
  return (
    <div className="space-y-3">
      <Link
        href="/profile/posts"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        {t("back")}
      </Link>
      {title && <h3 className="text-xl font-semibold break-words">{title}</h3>}
      {children}
    </div>
  );
}
