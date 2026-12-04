import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadUserImage } from "./user-upload-client";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const image = (type = "image/png", size = 10) =>
  new File([new Uint8Array(size)], "a.png", { type });

afterEach(() => vi.unstubAllGlobals());

describe("uploadUserImage", () => {
  it("signs, puts the file and completes the upload with the purpose", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ path: "incoming/u.1", signedUrl: "https://storage.test/put" }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        json({ file: { id: "m1", path: "users/u/a.webp", width: 10, height: 10 } }),
      );
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadUserImage(image(), "AVATAR")).toEqual({
      ok: true,
      file: { id: "m1", path: "users/u/a.webp", width: 10, height: 10 },
    });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/me/media/sign");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("https://storage.test/put");
    expect(JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body))).toEqual({
      path: "incoming/u.1",
      name: "a.png",
      purpose: "AVATAR",
    });
  });

  it("refuses unsupported and empty files before any request", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    expect(await uploadUserImage(image("image/svg+xml"), "CONTENT")).toEqual({
      ok: false,
      error: "unsupportedType",
    });
    expect(await uploadUserImage(image("image/png", 0), "CONTENT")).toEqual({
      ok: false,
      error: "invalidImage",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the server's error codes on", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>().mockResolvedValueOnce(json({ error: "dailyImageLimit" }, 429)),
    );
    expect(await uploadUserImage(image(), "CONTENT")).toEqual({
      ok: false,
      error: "dailyImageLimit",
    });

    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          json({ path: "incoming/u.1", signedUrl: "https://storage.test/put" }),
        )
        .mockResolvedValueOnce(new Response(null, { status: 413 })),
    );
    expect(await uploadUserImage(image(), "CONTENT")).toEqual({
      ok: false,
      error: "imageTooLarge",
    });

    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          json({ path: "incoming/u.1", signedUrl: "https://storage.test/put" }),
        )
        .mockResolvedValueOnce(new Response(null, { status: 200 }))
        .mockResolvedValueOnce(json({ error: "invalidImage" }, 415)),
    );
    expect(await uploadUserImage(image(), "CONTENT")).toEqual({ ok: false, error: "invalidImage" });

    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new TypeError("offline")));
    expect(await uploadUserImage(image(), "CONTENT")).toEqual({ ok: false, error: "serverError" });
  });
});
