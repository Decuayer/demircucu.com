// @vitest-environment node
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { prepareUserImage, USER_IMAGE_MAX_WIDTH } from "./user-image";
import { isIncomingPath, isUserIncomingPath } from "@/lib/upload/policy";

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } } });

describe("prepareUserImage", () => {
  it("re-encodes to WebP, caps the width at 2000 px and drops EXIF / GPS", async () => {
    const jpeg = await solid(3000, 1500)
      .withMetadata({ exif: { IFD0: { Copyright: "secret", Artist: "someone" } } })
      .jpeg()
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();

    const result = await prepareUserImage(jpeg);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const out = await sharp(result.image.bytes).metadata();
    expect(out.format).toBe("webp");
    expect(out.width).toBe(USER_IMAGE_MAX_WIDTH);
    expect(out.height).toBe(1000);
    expect(out.exif).toBeUndefined();
    expect(result.image).toMatchObject({ width: 2000, height: 1000 });
    expect(result.image.blurDataUrl).toMatch(/^data:image\/webp;base64,/);
    expect(result.image.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("never enlarges small images", async () => {
    const result = await prepareUserImage(await solid(300, 200).png().toBuffer());
    expect(result.ok && result.image).toMatchObject({ width: 300, height: 200 });
  });

  it("refuses SVG, HTML and unknown bytes, whatever the name or declared type", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    expect(await prepareUserImage(svg)).toEqual({ ok: false, reason: "unsupportedType" });
    expect(await prepareUserImage(Buffer.from("<html><body>x</body></html>"))).toEqual({
      ok: false,
      reason: "unsupportedType",
    });
    const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
    expect(await prepareUserImage(pdf)).toEqual({ ok: false, reason: "unsupportedType" });
  });

  it("refuses images over 40 megapixels before decoding them (decompression bombs)", async () => {
    // 8000 x 6000 = 48 MP of one colour compresses to a few hundred kilobytes.
    const bomb = await solid(8000, 6000).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    expect(await prepareUserImage(bomb)).toEqual({ ok: false, reason: "tooManyPixels" });
  });

  it("reports a damaged image as invalid", async () => {
    const png = await solid(10, 10).png().toBuffer();
    expect(await prepareUserImage(png.subarray(0, 40))).toEqual({
      ok: false,
      reason: "invalidImage",
    });
  });
});

describe("incoming upload paths", () => {
  const owner = "11111111-2222-4333-8444-555555555555";
  const other = "99999999-2222-4333-8444-555555555555";
  const uuid = "0b0f8f5e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";

  it("binds a user's upload to that user", () => {
    expect(isUserIncomingPath(`incoming/${owner}.${uuid}`, owner)).toBe(true);
    expect(isUserIncomingPath(`incoming/${owner}.${uuid}`, other)).toBe(false);
    expect(isUserIncomingPath(`incoming/${uuid}`, owner)).toBe(false);
    expect(isUserIncomingPath(`incoming/${owner}.${uuid}/../x`, owner)).toBe(false);
    expect(isUserIncomingPath(42, owner)).toBe(false);
  });

  it("keeps the admin route to admin uploads", () => {
    expect(isIncomingPath(`incoming/${uuid}`)).toBe(true);
    expect(isIncomingPath(`incoming/${owner}.${uuid}`)).toBe(false);
  });
});
