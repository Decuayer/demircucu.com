// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminGuardModule, jsonPost, viewer } from "@/tests/helpers/route-admin";

/** Step 1 of an upload: a one-time storage URL, for a same-origin admin request only. */

vi.mock("@/lib/auth/guards", () => adminGuardModule);
const tasks: (() => unknown)[] = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  after: (task: () => unknown) => tasks.push(task),
}));
const createIncomingUpload = vi.fn();
const purgeStaleIncoming = vi.fn();
vi.mock("@/lib/supabase/storage", () => ({ createIncomingUpload, purgeStaleIncoming }));

const { POST } = await import("./route");
const URL_ = "https://site.test/api/upload/sign";

beforeEach(() => {
  viewer.role = "admin";
  tasks.length = 0;
  createIncomingUpload.mockReset().mockResolvedValue({
    ok: true,
    path: "incoming/abc",
    signedUrl: "https://storage.test/upload?token=t",
  });
  purgeStaleIncoming.mockReset().mockResolvedValue(0);
});

describe("POST /api/upload/sign", () => {
  it("refuses a cross-site request before checking the session (CSRF)", async () => {
    const response = await POST(
      jsonPost(URL_, { size: 10, type: "image/png" }, "https://evil.test"),
    );
    expect(response.status).toBe(403);
    expect(createIncomingUpload).not.toHaveBeenCalled();
  });

  it("needs an admin: 401 signed out, 403 for other users", async () => {
    viewer.role = "anonymous";
    expect((await POST(jsonPost(URL_, { size: 10, type: "image/png" }))).status).toBe(401);
    viewer.role = "user";
    expect((await POST(jsonPost(URL_, { size: 10, type: "image/png" }))).status).toBe(403);
    expect(createIncomingUpload).not.toHaveBeenCalled();
  });

  it("rejects unknown types, broken bodies and files over the type's limit", async () => {
    for (const body of [{ size: 10, type: "text/html" }, { size: -1, type: "image/png" }, "{"]) {
      expect((await POST(jsonPost(URL_, body))).status, JSON.stringify(body)).toBe(400);
    }
    // An icon may be at most 512 KB although other types allow more.
    const icon = await POST(jsonPost(URL_, { size: 600 * 1024, type: "image/x-icon" }));
    expect(icon.status).toBe(413);
    expect(await icon.json()).toEqual({ error: "tooLarge" });
    expect(createIncomingUpload).not.toHaveBeenCalled();
  });

  it("returns the signed URL and clears abandoned uploads afterwards", async () => {
    const response = await POST(jsonPost(URL_, { size: 1024, type: "application/pdf" }));
    expect(await response.json()).toEqual({
      path: "incoming/abc",
      signedUrl: "https://storage.test/upload?token=t",
    });
    expect(purgeStaleIncoming).not.toHaveBeenCalled();
    await tasks[0]!();
    expect(purgeStaleIncoming).toHaveBeenCalledWith(24 * 60 * 60 * 1000);
  });

  it("reports a storage failure as a bad gateway", async () => {
    createIncomingUpload.mockResolvedValue({ ok: false });
    expect((await POST(jsonPost(URL_, { size: 1024, type: "image/png" }))).status).toBe(502);
  });
});
