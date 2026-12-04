import { describe, expect, it } from "vitest";
import {
  firstFreeUsername,
  isValidUsernameFormat,
  randomUsername,
  usernameFromName,
  usernameSchema,
} from "./username";
import { isReservedUsername, RESERVED_USERNAMES } from "./reserved-usernames";

describe("username format", () => {
  it.each(["abc", "demir.cucu", "ada_lovelace", "a1b2", "x".repeat(30)])("accepts %s", (u) => {
    expect(isValidUsernameFormat(u)).toBe(true);
  });

  it.each([
    "ab",
    "x".repeat(31),
    "Demir",
    ".abc",
    "abc.",
    "_abc",
    "abc_",
    "a..b",
    "a__b",
    "a._b",
    "a-b",
    "ayşe",
    "a b",
  ])("rejects %s", (u) => {
    expect(isValidUsernameFormat(u)).toBe(false);
  });

  it("is every reserved word lowercase, so the case-insensitive check works", () => {
    for (const word of RESERVED_USERNAMES) expect(word).toBe(word.toLowerCase());
  });
});

describe("usernameSchema", () => {
  it("lowercases and trims before checking", () => {
    expect(usernameSchema.parse("  Demir.Cucu2 ")).toBe("demir.cucu2");
  });

  it("returns i18n error codes", () => {
    const issue = (value: string) => usernameSchema.safeParse(value).error?.issues[0]?.message;
    expect(issue("ab")).toBe("usernameTooShort");
    expect(issue("x".repeat(31))).toBe("usernameTooLong");
    expect(issue("a..b")).toBe("usernameInvalid");
    expect(issue("Admin")).toBe("usernameReserved");
    expect(issue("DEMIRCUCU")).toBe("usernameReserved");
  });

  it("knows reserved words in any case", () => {
    expect(isReservedUsername("Settings")).toBe(true);
    expect(isReservedUsername("settings.page")).toBe(false);
  });
});

describe("usernameFromName", () => {
  it.each([
    ["Demir Cücü", "demir.cucu"],
    ["İsmail Ağaoğlu", "ismail.agaoglu"],
    ["ŞULE IŞIK", "sule.isik"],
    ["  José   Müller-Lüdenscheidt ", "jose.muller.ludenscheidt"],
    ["Ada", "ada"],
    ["Ünal Öztürk Çağlayan Şimşekoğlu", "unal.ozturk.caglayan.simsekogl"],
  ])("%s -> %s", (name, expected) => {
    expect(usernameFromName(name)).toBe(expected);
  });

  it("gives null when nothing usable remains", () => {
    expect(usernameFromName(null)).toBeNull();
    expect(usernameFromName("")).toBeNull();
    expect(usernameFromName("李")).toBeNull();
    expect(usernameFromName("Al")).toBeNull();
  });

  it("never ends with a separator after truncation", () => {
    const u = usernameFromName("abcdefghij abcdefghij abcdefgh xyz");
    expect(u).toBe("abcdefghij.abcdefghij.abcdefgh");
    expect(isValidUsernameFormat(u ?? "")).toBe(true);
  });
});

describe("firstFreeUsername", () => {
  it("keeps a free base and numbers collisions", () => {
    const taken = new Set(["demir.cucu", "demir.cucu_2"]);
    expect(firstFreeUsername("ada", (u) => taken.has(u))).toBe("ada");
    expect(firstFreeUsername("demir.cucu", (u) => taken.has(u))).toBe("demir.cucu_3");
  });

  it("treats reserved words as taken, unless reserved names are allowed", () => {
    expect(firstFreeUsername("admin", () => false)).toBe("admin_2");
    expect(firstFreeUsername("demir.cucu", () => false, { allowReserved: true })).toBe(
      "demir.cucu",
    );
  });

  it("stays within 30 characters and valid", () => {
    const base = "a".repeat(30);
    const result = firstFreeUsername(base, (u) => u === base);
    expect(result).toBe(`${"a".repeat(28)}_2`);
    expect(isValidUsernameFormat(result)).toBe(true);
  });
});

describe("randomUsername", () => {
  it("is user_ with six characters from the allowed alphabet", () => {
    expect(randomUsername(() => 0)).toBe("user_aaaaaa");
    expect(randomUsername()).toMatch(/^user_[a-z0-9]{6}$/);
    expect(isValidUsernameFormat(randomUsername())).toBe(true);
  });
});
