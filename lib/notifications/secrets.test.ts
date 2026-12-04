// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { currentKey, decryptSecrets, encryptSecrets, maskSecret, SecretsKeyError } from "./secrets";

const KEY_1 = randomBytes(32).toString("base64");
const KEY_2 = randomBytes(32).toString("base64");
const env = { NOTIFICATION_SECRETS_KEY: KEY_1 };
const values = { accountSid: "AC" + "a".repeat(32), authToken: "b".repeat(32) };

describe("channel secrets", () => {
  it("round-trips with a fresh 96-bit IV every time", () => {
    const a = encryptSecrets(values, "SMS", 3, env);
    const b = encryptSecrets(values, "SMS", 3, env);
    expect(a.iv).toHaveLength(12);
    expect(a.authTag).toHaveLength(16);
    expect(a.iv.equals(b.iv)).toBe(false);
    expect(a.ciphertext.toString("utf8")).not.toContain("bbbb");
    expect(decryptSecrets(a, "SMS", 3, env)).toEqual(values);
  });

  it("does not decrypt when copied to another channel or configuration version", () => {
    const sealed = encryptSecrets(values, "SMS", 3, env);
    expect(() => decryptSecrets(sealed, "WHATSAPP", 3, env)).toThrow();
    expect(() => decryptSecrets(sealed, "SMS", 4, env)).toThrow();
  });

  it("detects tampering", () => {
    const sealed = encryptSecrets(values, "SMS", 1, env);
    sealed.ciphertext[0] = (sealed.ciphertext[0] ?? 0) ^ 1;
    expect(() => decryptSecrets(sealed, "SMS", 1, env)).toThrow();
  });

  it("reads secrets of the previous key during a rotation", () => {
    const old = encryptSecrets(values, "SMS", 1, {
      NOTIFICATION_SECRETS_KEY: KEY_1,
      NOTIFICATION_SECRETS_KEY_VERSION: "1",
    });
    const rotated = {
      NOTIFICATION_SECRETS_KEY: KEY_2,
      NOTIFICATION_SECRETS_KEY_VERSION: "2",
      NOTIFICATION_SECRETS_KEY_PREVIOUS: KEY_1,
      NOTIFICATION_SECRETS_KEY_PREVIOUS_VERSION: "1",
    };
    expect(decryptSecrets(old, "SMS", 1, rotated)).toEqual(values);
    expect(encryptSecrets(values, "SMS", 1, rotated).keyVersion).toBe(2);
    expect(() =>
      decryptSecrets(old, "SMS", 1, {
        NOTIFICATION_SECRETS_KEY: KEY_2,
        NOTIFICATION_SECRETS_KEY_VERSION: "2",
      }),
    ).toThrow(SecretsKeyError);
  });

  it("refuses a missing or malformed key", () => {
    expect(currentKey({})).toBeNull();
    expect(() => encryptSecrets(values, "SMS", 1, {})).toThrow(SecretsKeyError);
    expect(() => currentKey({ NOTIFICATION_SECRETS_KEY: "c2hvcnQ=" })).toThrow(SecretsKeyError);
    expect(() =>
      currentKey({ NOTIFICATION_SECRETS_KEY: KEY_1, NOTIFICATION_SECRETS_KEY_VERSION: "0" }),
    ).toThrow(SecretsKeyError);
  });

  it("masks all but the last four characters", () => {
    expect(maskSecret("b".repeat(28) + "wxyz")).toBe("••••wxyz");
    expect(maskSecret("abcdefgh")).toBe("••••gh");
    expect(maskSecret("abc")).toBe("••••");
  });
});
