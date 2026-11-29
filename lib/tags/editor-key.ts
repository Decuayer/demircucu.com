import { formSnapshot } from "@/lib/forms/dirty";

/** The fields the admin tag editor shows (lib/data/admin.ts `AdminTag` has them all). */
export interface EditableTag {
  id: string;
  slug: string;
  aliases: string[];
  name: string;
  nameTr: string | null;
  nameEn: string | null;
  kind: string;
  parentId: string | null;
  isSkill: boolean;
  hidden: boolean;
  featured: boolean;
  icon: string | null;
  descriptionTr: string | null;
  descriptionEn: string | null;
}

/**
 * React key of the admin tag editor: the tag and every field the editor shows, so a new value from
 * the server is a new editor. A refresh that lands after the editor opened (a quick switch right
 * after saving) then shows the saved values, instead of stale ones the next save would write
 * back. Unchanged data keeps the key, so a refresh does not throw away edits in progress.
 */
export function tagEditorKey(tag: EditableTag): string {
  return [
    tag.id,
    tag.slug,
    tag.aliases.join(","),
    formSnapshot({
      name: tag.name,
      nameTr: tag.nameTr,
      nameEn: tag.nameEn,
      kind: tag.kind,
      parentId: tag.parentId,
      isSkill: tag.isSkill,
      hidden: tag.hidden,
      featured: tag.featured,
      icon: tag.icon,
      descriptionTr: tag.descriptionTr,
      descriptionEn: tag.descriptionEn,
    }),
  ].join(":");
}
