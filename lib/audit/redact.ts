/**
 * Central redaction for audit records: values of sensitive keys never reach `changes` or
 * `metadata`, at any depth. Long strings are shortened so records stay small.
 */
export const REDACTED = "[redacted]";

/** Key names whose values are never stored (passwords, tokens, secrets, API keys, cookies...). */
export const SENSITIVE_KEY =
  /(pass(word|wd|phrase)?|secret|token|api[-_]?key|authorization|cookie|credential|private[-_]?key|otp|signature|ciphertext|auth[-_]?tag|iv$)/i;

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
        .map(([key, item]) => [key, SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1)]),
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
    changes[key] = SENSITIVE_KEY.test(key)
      ? { before: REDACTED, after: REDACTED }
      : { before: a, after: b };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
