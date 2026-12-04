import { describe, expect, it } from "vitest";
import { fieldChanges, isSensitiveKey, REDACTED, redact } from "./redact";

describe("redact", () => {
  it("masks sensitive keys at any depth, whatever their case", () => {
    expect(
      redact({
        password: "p",
        nested: { apiKey: "k", API_KEY: "k", accessToken: "t", Authorization: "Bearer x" },
        list: [{ clientSecret: "s", ok: 1 }],
        secretCiphertext: "c",
        secretIv: "iv",
        name: "Ada",
      }),
    ).toEqual({
      password: REDACTED,
      nested: {
        apiKey: REDACTED,
        API_KEY: REDACTED,
        accessToken: REDACTED,
        Authorization: REDACTED,
      },
      list: [{ clientSecret: REDACTED, ok: 1 }],
      secretCiphertext: REDACTED,
      secretIv: REDACTED,
      name: "Ada",
    });
  });

  it("serialises dates and big integers, shortens long strings", () => {
    const value = redact({
      at: new Date("2026-01-01T00:00:00Z"),
      size: BigInt(10),
      text: "x".repeat(600),
    });
    expect(value).toMatchObject({ at: "2026-01-01T00:00:00.000Z", size: "10" });
    expect((value as { text: string }).text).toHaveLength(501);
  });

  it("drops prototype keys from untrusted objects", () => {
    const untrusted: unknown = JSON.parse(
      '{"__proto__": {"polluted": true}, "constructor": 1, "ok": 2}',
    );
    expect(redact(untrusted)).toEqual({ ok: 2 });
    expect(Object.prototype).not.toHaveProperty("polluted");
  });
});

describe("fieldChanges", () => {
  it("lists only changed fields with before and after", () => {
    expect(
      fieldChanges(
        { title: "a", slug: "s", hidden: false },
        { title: "b", slug: "s", hidden: true },
      ),
    ).toEqual({ title: { before: "a", after: "b" }, hidden: { before: false, after: true } });
  });

  it("limits the comparison to the given fields and returns null when nothing changed", () => {
    expect(fieldChanges({ a: 1, b: 1 }, { a: 1, b: 2 }, ["a"])).toBeNull();
  });

  it("never stores a sensitive value, even when it changed", () => {
    expect(fieldChanges({ apiKey: "old" }, { apiKey: "new" })).toEqual({
      apiKey: { before: REDACTED, after: REDACTED },
    });
  });

  it("describes creations and deletions", () => {
    expect(fieldChanges(null, { slug: "x" })).toEqual({ slug: { before: null, after: "x" } });
    expect(fieldChanges({ slug: "x" }, null)).toEqual({ slug: { before: "x", after: null } });
  });
});

describe("isSensitiveKey", () => {
  it.each([
    "password",
    "newPassword",
    "API_KEY",
    "apiKey",
    "apikey",
    "clientSecret",
    "secretIv",
    "secretAuthTag",
    "access_token",
    "Authorization",
    "set-cookie",
    "privateKey",
    "otp",
  ])("masks %s", (key) => expect(isSensitiveKey(key)).toBe(true));

  it.each([
    "cooldownBypassed",
    "footprint",
    "passage",
    "author",
    "keyboard",
    "username",
    "tokenizer",
    "division",
  ])("keeps %s", (key) => expect(isSensitiveKey(key)).toBe(false));
});
