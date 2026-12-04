/**
 * Correlation id of a request (G7). `proxy.ts` sets a fresh one on every page request (any value
 * sent by the client is replaced) and forwards it to the app as a request header; route handlers
 * under /api, which the proxy does not run for, fall back to the platform's id or a new one.
 */
export const REQUEST_ID_HEADER = "x-request-id";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function isRequestId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}
