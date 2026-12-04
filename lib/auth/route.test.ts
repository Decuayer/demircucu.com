// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { AuthorizationError } from "./errors";

const guard = vi.hoisted(() => ({ requirePermission: vi.fn() }));
vi.mock("./guards", () => guard);

const { authorizeRoute } = await import("./route");

describe("authorizeRoute", () => {
  it("passes the profile through", async () => {
    guard.requirePermission.mockResolvedValueOnce({ id: "a1", role: "ADMIN" });
    expect(await authorizeRoute("media.manage")).toEqual({
      ok: true,
      profile: { id: "a1", role: "ADMIN" },
    });
  });

  it.each([
    ["unauthenticated", 401],
    ["forbidden", 403],
    ["banned", 403],
  ] as const)("answers %s with %i and the code", async (code, status) => {
    guard.requirePermission.mockRejectedValueOnce(new AuthorizationError(code));
    const result = await authorizeRoute("media.manage");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(status);
      expect(await result.response.json()).toEqual({ error: code });
    }
  });

  it("does not swallow other errors", async () => {
    guard.requirePermission.mockRejectedValueOnce(new Error("database down"));
    await expect(authorizeRoute("media.manage")).rejects.toThrow("database down");
  });
});
