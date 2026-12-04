import { randomInt } from "node:crypto";
import { z } from "zod";
import { impersonatesProtectedName, isReservedUsername } from "./reserved-usernames";

/**
 * Username rules (G2). The same format is enforced by the Profile_username_format CHECK in the
 * database; zod adds the reserved words and readable error codes (`validation.*` messages).
 *
 *   3-30 characters, lowercase letters, digits, "." and "_", starting and ending with a letter or
 *   digit, no "..", "__", "._" or "_.".
 */
import { USERNAME_MAX, USERNAME_MIN } from "./username-rules";

export { USERNAME_MAX, USERNAME_MIN };
const FORMAT = /^[a-z0-9]([a-z0-9._]*[a-z0-9])?$/;
const DOUBLE_SEPARATOR = /[._]{2}/;

export function isValidUsernameFormat(value: string): boolean {
  return (
    value.length >= USERNAME_MIN &&
    value.length <= USERNAME_MAX &&
    FORMAT.test(value) &&
    !DOUBLE_SEPARATOR.test(value)
  );
}

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN, { error: "usernameTooShort" })
  .max(USERNAME_MAX, { error: "usernameTooLong" })
  .refine(isValidUsernameFormat, { error: "usernameInvalid" })
  .refine((value) => !isReservedUsername(value), { error: "usernameReserved" });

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

/**
 * Username candidate from a person's name: Turkish letters transliterated ("Demir Cücü" ->
 * "demir.cucu"), other accents removed, words joined with ".". Null when nothing valid remains.
 */
export function usernameFromName(name: string | null | undefined): string | null {
  if (!name) return null;
  const ascii = name
    .replace(/[çğıöşüÇĞİÖŞÜ]/g, (letter) => TURKISH[letter] ?? letter)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  const candidate = ascii
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, USERNAME_MAX)
    .replace(/\.+$/, "");
  return isValidUsernameFormat(candidate) ? candidate : null;
}

const SUFFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** `user_` and six random characters: for people without a usable name. */
export function randomUsername(random: (max: number) => number = randomInt): string {
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += SUFFIX_ALPHABET[random(SUFFIX_ALPHABET.length)];
  return `user_${suffix}`;
}

/**
 * First free username for a base: the base itself, then "<base>_2", "<base>_3", ... (cut so
 * the result stays within 30 characters). Reserved words count as taken unless `allowReserved`
 * (the site owner's own admin account may use the owner's names). Null when no variant of the
 * base is acceptable (an impersonating base): the caller uses a random name instead.
 */
export function firstFreeUsername(
  base: string,
  isTaken: (username: string) => boolean,
  options: { allowReserved?: boolean } = {},
): string | null {
  const free = (candidate: string) =>
    !isTaken(candidate) && (options.allowReserved === true || !isReservedUsername(candidate));
  if (free(base)) return base;
  // A suffix never makes an impersonating name acceptable; callers fall back to a random name.
  if (options.allowReserved !== true && impersonatesProtectedName(base)) return null;
  for (let n = 2; n < 10_000; n++) {
    const suffix = `_${n}`;
    const head = base.slice(0, USERNAME_MAX - suffix.length).replace(/[._]+$/, "");
    const candidate = `${head}${suffix}`;
    if (free(candidate)) return candidate;
  }
  return null;
}
