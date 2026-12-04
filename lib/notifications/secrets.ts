import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { NotificationChannelKind } from "@prisma/client";

/**
 * Channel credentials entered in the admin panel (G6) are stored encrypted:
 *
 * - AES-256-GCM, a random 96-bit IV for every encryption, a 128-bit tag;
 * - additional authenticated data "<channel>:<configVersion>": a ciphertext copied to another
 *   channel or another configuration version does not decrypt;
 * - the key comes from NOTIFICATION_SECRETS_KEY (32 bytes, base64) with its version
 *   NOTIFICATION_SECRETS_KEY_VERSION (default 1). During a rotation the old key stays readable as
 *   NOTIFICATION_SECRETS_KEY_PREVIOUS / _PREVIOUS_VERSION (scripts/rotate-notification-key.ts).
 *
 * Plain values never leave the server: responses, logs and audit records only see `maskSecret`.
 * (Not marked server-only so scripts/rotate-notification-key.ts can use it; `node:crypto` keeps it
 * out of browser bundles.)
 */

export type SecretValues = Record<string, string>;

export interface EncryptedSecrets {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
}

interface Key {
  version: number;
  bytes: Buffer;
}

type Env = Record<string, string | undefined>;

export class SecretsKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretsKeyError";
  }
}

function parseKey(
  raw: string | undefined,
  versionRaw: string | undefined,
  name: string,
): Key | null {
  if (!raw) return null;
  const bytes = Buffer.from(raw.trim(), "base64");
  if (bytes.length !== 32) throw new SecretsKeyError(`${name} must be 32 bytes, base64 encoded`);
  const version = Number.parseInt(versionRaw ?? "1", 10);
  if (!Number.isInteger(version) || version < 1)
    throw new SecretsKeyError(`${name}_VERSION must be a positive integer`);
  return { version, bytes };
}

export function currentKey(env: Env = process.env): Key | null {
  return parseKey(
    env.NOTIFICATION_SECRETS_KEY,
    env.NOTIFICATION_SECRETS_KEY_VERSION,
    "NOTIFICATION_SECRETS_KEY",
  );
}

function keyFor(version: number, env: Env): Key {
  const current = currentKey(env);
  if (current?.version === version) return current;
  const previous = parseKey(
    env.NOTIFICATION_SECRETS_KEY_PREVIOUS,
    env.NOTIFICATION_SECRETS_KEY_PREVIOUS_VERSION,
    "NOTIFICATION_SECRETS_KEY_PREVIOUS",
  );
  if (previous?.version === version) return previous;
  throw new SecretsKeyError(`no key for version ${version}`);
}

const aad = (channel: NotificationChannelKind, configVersion: number) =>
  Buffer.from(`${channel}:${configVersion}`, "utf8");

export function encryptSecrets(
  values: SecretValues,
  channel: NotificationChannelKind,
  configVersion: number,
  env: Env = process.env,
): EncryptedSecrets {
  const key = currentKey(env);
  if (!key) throw new SecretsKeyError("NOTIFICATION_SECRETS_KEY is not set");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.bytes, iv);
  cipher.setAAD(aad(channel, configVersion));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion: key.version };
}

export function decryptSecrets(
  encrypted: EncryptedSecrets,
  channel: NotificationChannelKind,
  configVersion: number,
  env: Env = process.env,
): SecretValues {
  const key = keyFor(encrypted.keyVersion, env);
  const decipher = createDecipheriv("aes-256-gcm", key.bytes, encrypted.iv);
  decipher.setAAD(aad(channel, configVersion));
  decipher.setAuthTag(encrypted.authTag);
  const plain = Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]).toString(
    "utf8",
  );
  const parsed: unknown = JSON.parse(plain);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

/** "••••abcd": the last four characters only, never more than a quarter of the value. */
export function maskSecret(value: string): string {
  const visible = value.length >= 16 ? 4 : Math.floor(value.length / 4);
  return `••••${visible > 0 ? value.slice(-visible) : ""}`;
}
