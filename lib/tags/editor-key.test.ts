import { describe, expect, it } from "vitest";
import { tagEditorKey, type EditableTag } from "./editor-key";

const tag: EditableTag = {
  id: "t1",
  slug: "typescript",
  aliases: ["ts"],
  name: "TypeScript",
  nameTr: null,
  nameEn: null,
  kind: "LANGUAGE",
  parentId: null,
  isSkill: true,
  hidden: false,
  featured: false,
  icon: null,
  descriptionTr: null,
  descriptionEn: null,
};

describe("tagEditorKey", () => {
  it("stays the same for the same data (a refresh keeps edits in progress)", () => {
    expect(tagEditorKey({ ...tag })).toBe(tagEditorKey(tag));
    // Field order and empty-value spelling do not matter.
    expect(tagEditorKey({ ...tag, descriptionEn: "" })).toBe(tagEditorKey(tag));
  });

  it("changes when any field the editor shows changes on the server", () => {
    const changed: Partial<EditableTag>[] = [
      { descriptionEn: "Typed JavaScript" },
      { descriptionTr: "Tipli JavaScript" },
      { name: "TS" },
      { slug: "ts-lang" },
      { aliases: ["ts", "tsx"] },
      { parentId: "web" },
      { hidden: true },
      { featured: true },
      { icon: "Code2" },
      { kind: "TOPIC" },
      { isSkill: false },
      { nameTr: "TypeScript (TR)" },
      { nameEn: "TypeScript (EN)" },
    ];
    for (const change of changed) {
      expect(tagEditorKey({ ...tag, ...change }), JSON.stringify(change)).not.toBe(
        tagEditorKey(tag),
      );
    }
  });
});
