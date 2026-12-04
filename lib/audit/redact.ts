/**
 * Central redaction for audit records: values of sensitive keys never reach `changes` or
 * `metadata`, at any depth. Long strings are shortened so records stay small.
 */
export const REDACTED = "[redacted]";

/** Key words whose values are never stored (passwords, tokens, secrets, API keys, cookies...). */
const SENSITIVE_WORDS: ReadonlySet<string> = new Set([
  "password",
  "passwd",
  "passphrase",
  "pwd",
  "secret",
  "secrets",
  "token",
  "tokens",
  "authorization",
  "cookie",
  "cookies",
  "credential",
  "credentials",
  "otp",
  "signature",
  "ciphertext",
  "iv",
]);
const SENSITIVE_PAIRS = ["api key", "private key", "auth tag", "access key"] as const;

/**
 * Whether a key names a sensitive value. Keys are split into words at camelCase, "_", "-" and
 * "." ("clientSecret", "API_KEY", "secretIv"), so "cooldownBypassed" or "footprint" are not.
 */
export function isSensitiveKey(key: string): boolean {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (words.some((word) => SENSITIVE_WORDS.has(word))) return true;
  const joined = ` ${words.join(" ")} `;
  return (
    SENSITIVE_PAIRS.some((pair) => joined.includes(` ${pair} `)) || words.join("") === "apikey"
  );
}

const MAX_STRING = 500;
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);
const MAX_DEPTH = 6;

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export function redact(value: unknown, depth = 0): Json {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (typeof value === "object") {
    // Built with fromEntries (own data properties) and without prototype keys, so a key taken
    // from request data can never write to an object prototype.
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !PROTOTYPE_KEYS.has(key))
        .map(([key, item]) => [key, isSensitiveKey(key) ? REDACTED : redact(item, depth + 1)]),
    );
  }
  return null;
}

export type FieldChanges = Record<string, { before: Json; after: Json }>;

/**
 * Field-level `{ before, after }` of the given fields (default: every key of either side) that
 * differ. Values are redacted; null when nothing changed.
 */
export function fieldChanges(
  before: Readonly<Record<string, unknown>> | null,
  after: Readonly<Record<string, unknown>> | null,
  fields?: readonly string[],
): FieldChanges | null {
  const keys = fields ?? [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
  const changes: FieldChanges = {};
  for (const key of keys) {
    const a = redact(before?.[key]);
    const b = redact(after?.[key]);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    changes[key] = isSensitiveKey(key)
      ? { before: REDACTED, after: REDACTED }
      : { before: a, after: b };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
