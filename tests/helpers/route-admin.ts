/**
 * Admin guard for unit tests of route handlers: `role` decides what `requireAdmin` does.
 * Register with `vi.mock("@/lib/auth/guards", () => adminGuardModule)` after importing this.
 */
import { NextRequest } from "next/server";
import { AuthorizationError } from "@/lib/auth/errors";

export const viewer: { role: "admin" | "user" | "anonymous" } = { role: "admin" };

export const adminGuardModule = {
  requireAdmin: async () => {
    if (viewer.role === "anonymous") throw new AuthorizationError("unauthenticated");
    if (viewer.role === "user") throw new AuthorizationError("forbidden");
    return { id: "admin-id", role: "ADMIN" };
  },
};

/** A same-origin POST with a JSON body, as the admin panel sends it. */
export function jsonPost(url: string, body: unknown, origin = new URL(url).origin) {
  return new NextRequest(url, {
    method: "POST",
    headers: { origin, host: new URL(url).host, "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}
