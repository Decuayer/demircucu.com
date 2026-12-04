import { randomInt } from "node:crypto";

const TURKISH: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
  Ç: "c",
  Ğ: "g",
  İ: "i",
  Ö: "o",
  Ş: "s",
  Ü: "u",
};
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** URL slug of a title: Turkish letters transliterated, words joined with "-", at most 80. */
export function slugify(title: string): string {
  return title
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (letter) => TURKISH[letter] ?? letter)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
}

/**
 * Slug of a community post: the title's slug and a random suffix, so two posts with the same
 * title never collide and the slug does not need to change when the title does.
 */
export function communitySlug(title: string, random: (max: number) => number = randomInt): string {
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += ALPHABET[random(ALPHABET.length)];
  const base = slugify(title) || "post";
  return `${base}-${suffix}`;
}
