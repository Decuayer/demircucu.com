/**
 * Guards for unit tests of route handlers: `viewer.role` decides what `requirePermission` does
 * (an ADMIN has every permission, a USER none). Register with
 * `vi.mock("@/lib/auth/guards", () => adminGuardModule)` after importing this, and
 * `vi.mock("@/lib/audit/record", () => auditModule)` for handlers that write audit records.
 */
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { AuthorizationError } from "@/lib/auth/errors";
import type { AuditEntry } from "@/lib/audit/record";

export const viewer: { role: "admin" | "user" | "anonymous" | "banned" } = { role: "admin" };

export const adminGuardModule = {
  requirePermission: async () => {
    if (viewer.role === "anonymous") throw new AuthorizationError("unauthenticated");
    if (viewer.role === "banned") throw new AuthorizationError("banned");
    if (viewer.role === "user") throw new AuthorizationError("forbidden");
    return { id: "admin-id", role: "ADMIN" };
  },
};

/** Audit entries written by the handler under test (in order). */
export const auditEntries: AuditEntry[] = [];

export const auditModule = {
  actorOf: (profile: { id: string; role: string }) => ({
    id: profile.id,
    type: "ADMIN",
    role: profile.role,
  }),
  withAudit: vi.fn(
    async <T>(_actor: unknown, work: (tx: object, audit: (e: AuditEntry) => void) => Promise<T>) =>
      work({}, (entry) => auditEntries.push(entry)),
  ),
};

/** A same-origin POST with a JSON body, as the admin panel sends it. */
export function jsonPost(url: string, body: unknown, origin = new URL(url).origin) {
  return new NextRequest(url, {
    method: "POST",
    headers: { origin, host: new URL(url).host, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
