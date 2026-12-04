import "server-only";
import { createHash } from "node:crypto";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";
import { MAX_INPUT_PIXELS } from "./image";

/**
 * Image processing for users' uploads and imported URLs (G3). Stricter than the admin pipeline:
 *
 * - type from the magic bytes, JPEG, PNG, WebP, GIF or AVIF only (no SVG: it can carry scripts);
 * - at most 40 megapixels decoded (decompression bombs are refused before decoding);
 * - always re-encoded to WebP, at most 2000 px wide, EXIF / GPS and all other metadata dropped
 *   (sharp keeps none unless asked), animation kept for GIF and WebP;
 * - width, height and a blur placeholder for `next/image`, a sha256 of the original bytes.
 */
export const USER_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
] as const;
export const USER_IMAGE_MAX_WIDTH = 2000;

export interface PreparedUserImage {
  bytes: Buffer;
  width: number;
  height: number;
  blurDataUrl: string | null;
  /** sha256 of the original bytes; deduplication key per owner. */
  contentHash: string;
}

export type UserImageResult =
  | { ok: true; image: PreparedUserImage }
  | { ok: false; reason: "unsupportedType" | "invalidImage" | "tooManyPixels" };

const ALLOWED: ReadonlySet<string> = new Set(USER_IMAGE_TYPES);

export async function prepareUserImage(original: Buffer): Promise<UserImageResult> {
  const detected = await fileTypeFromBuffer(original);
  if (!detected || !ALLOWED.has(detected.mime)) return { ok: false, reason: "unsupportedType" };
  const animated = detected.mime === "image/gif" || detected.mime === "image/webp";
  try {
    const meta = await sharp(original, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    const frameHeight = meta.pageHeight ?? meta.height ?? 0;
    if ((meta.width ?? 0) * frameHeight > MAX_INPUT_PIXELS) {
      return { ok: false, reason: "tooManyPixels" };
    }
    const result = await sharp(original, { limitInputPixels: MAX_INPUT_PIXELS, animated })
      .rotate()
      .resize({ width: USER_IMAGE_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });
    const height = result.info.pageHeight ?? result.info.height;
    const tiny = await sharp(result.data, { animated: false })
      .resize(16, 16, { fit: "inside" })
      .webp({ quality: 40 })
      .toBuffer()
      .then((buffer) => `data:image/webp;base64,${buffer.toString("base64")}`)
      .catch(() => null);
    return {
      ok: true,
      image: {
        bytes: result.data,
        width: result.info.width,
        height,
        blurDataUrl: tiny,
        contentHash: createHash("sha256").update(original).digest("hex"),
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/pixel limit/i.test(message)) return { ok: false, reason: "tooManyPixels" };
    return { ok: false, reason: "invalidImage" };
  }
}
