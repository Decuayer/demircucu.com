// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminGuardModule,
  auditEntries,
  auditModule,
  jsonPost,
  viewer,
} from "@/tests/helpers/route-admin";

/**
 * Step 2 of an upload: the object put into `incoming/` is checked from its bytes and added to the
 * media library; the incoming object is removed whatever happens.
 */

vi.mock("@/lib/auth/guards", () => adminGuardModule);
vi.mock("@/lib/audit/record", () => auditModule);
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const downloadObject = vi.fn();
const deleteFileFromStorage = vi.fn();
vi.mock("@/lib/supabase/storage", () => ({
  BUCKET_NAME: "media",
  downloadObject,
  deleteFileFromStorage,
  putObject: vi.fn(),
}));
const ingestUpload = vi.fn();
vi.mock("@/lib/media/ingest", () => ({ ingestUpload }));

const { POST } = await import("./route");
const URL_ = "https://site.test/api/upload";
const INCOMING = "incoming/0b0f8f5e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const body = (extra: object = {}) => ({ path: INCOMING, name: "photo.png", ...extra });

beforeEach(() => {
  viewer.role = "admin";
  auditEntries.length = 0;
  downloadObject.mockReset().mockResolvedValue({ ok: true, bytes: new Uint8Array([1, 2, 3]) });
  deleteFileFromStorage.mockReset().mockResolvedValue({ success: true });
  ingestUpload.mockReset().mockResolvedValue({
    ok: true,
    file: { id: "m1", path: "general/abc.webp" },
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/upload", () => {
  it("refuses cross-site and non-admin requests without touching storage", async () => {
    expect((await POST(jsonPost(URL_, body(), "https://evil.test"))).status).toBe(403);
    viewer.role = "anonymous";
    expect((await POST(jsonPost(URL_, body()))).status).toBe(401);
    viewer.role = "user";
    expect((await POST(jsonPost(URL_, body()))).status).toBe(403);
    expect(downloadObject).not.toHaveBeenCalled();
    expect(deleteFileFromStorage).not.toHaveBeenCalled();
  });

  it("only accepts objects in the incoming folder", async () => {
    for (const path of ["general/existing.png", "incoming/../general/x", "incoming/not-a-uuid"]) {
      expect((await POST(jsonPost(URL_, body({ path })))).status, path).toBe(400);
    }
    expect(downloadObject).not.toHaveBeenCalled();
  });

  it("adds the file to the library and removes the incoming object", async () => {
    const response = await POST(jsonPost(URL_, body({ folder: "blog" })));
    expect(await response.json()).toEqual({
      success: true,
      path: "general/abc.webp",
      file: { id: "m1", path: "general/abc.webp" },
    });
    expect(ingestUpload.mock.calls[0]![0]).toMatchObject({ folder: "blog", name: "photo.png" });
    expect(deleteFileFromStorage).toHaveBeenCalledWith(INCOMING);
  });

  it("maps rejections to statuses and still removes the incoming object", async () => {
    const cases: [unknown, number, string][] = [
      [{ ok: false, reason: "invalidImage" }, 415, "unsupportedType"],
      [{ ok: false, reason: "unsupportedType" }, 415, "unsupportedType"],
      [{ ok: false, reason: "empty" }, 415, "empty"],
      [{ ok: false, reason: "tooLarge" }, 413, "tooLarge"],
    ];
    for (const [result, status, error] of cases) {
      ingestUpload.mockResolvedValueOnce(result);
      const response = await POST(jsonPost(URL_, body()));
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error });
    }
    expect(deleteFileFromStorage).toHaveBeenCalledTimes(cases.length);
  });

  it("handles a missing or oversized object and a processing failure", async () => {
    downloadObject.mockResolvedValueOnce({ ok: false, reason: "missing" });
    expect((await POST(jsonPost(URL_, body()))).status).toBe(400);
    downloadObject.mockResolvedValueOnce({ ok: false, reason: "tooLarge" });
    expect((await POST(jsonPost(URL_, body()))).status).toBe(413);
    ingestUpload.mockRejectedValueOnce(new Error("sharp failed"));
    const failed = await POST(jsonPost(URL_, body()));
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "serverError" });
    expect(deleteFileFromStorage).toHaveBeenCalledTimes(3);
  });

  it("records one audit entry for a new file and none for a reused one", async () => {
    ingestUpload.mockResolvedValueOnce({
      ok: true,
      reused: false,
      file: { id: "m9", path: "general/new.webp", type: "image/webp", size: 10 },
    });
    expect((await POST(jsonPost(URL_, body()))).status).toBe(200);
    expect(auditEntries).toEqual([
      expect.objectContaining({
        action: "media.uploaded",
        targetType: "media_file",
        targetId: "m9",
      }),
    ]);

    auditEntries.length = 0;
    ingestUpload.mockResolvedValueOnce({ ok: true, reused: true, file: { id: "m9", path: "x" } });
    expect((await POST(jsonPost(URL_, body()))).status).toBe(200);
    expect(auditEntries).toEqual([]);
  });

  it("refuses a banned admin with 403 and the banned code", async () => {
    viewer.role = "banned";
    const response = await POST(jsonPost(URL_, body()));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "banned" });
    expect(downloadObject).not.toHaveBeenCalled();
  });
});
