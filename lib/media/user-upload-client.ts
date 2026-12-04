import { isUserImageType } from "./user-image-types";

/** A stored user image as the endpoints return it (subset the browser needs). */
export interface UploadedUserImage {
  id: string;
  path: string;
  width: number | null;
  height: number | null;
}

export type UserUploadResult = { ok: true; file: UploadedUserImage } | { ok: false; error: string };

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; data: unknown }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: response.ok, data: await response.json().catch(() => null) };
}

function field(data: unknown, key: string): unknown {
  return typeof data === "object" && data !== null ? Reflect.get(data, key) : undefined;
}

function errorCode(data: unknown): string {
  const code = field(data, "error");
  return typeof code === "string" ? code : "serverError";
}

function uploadedImage(data: unknown): UploadedUserImage | null {
  const file = field(data, "file");
  const id = field(file, "id");
  const path = field(file, "path");
  if (typeof id !== "string" || typeof path !== "string") return null;
  const width = field(file, "width");
  const height = field(file, "height");
  return {
    id,
    path,
    width: typeof width === "number" ? width : null,
    height: typeof height === "number" ? height : null,
  };
}

/**
 * A user's image upload: a one-time URL (`POST /api/me/media/sign`), the file straight to
 * Storage, then `POST /api/me/media` verifies, processes and stores it. Errors are codes the
 * `errors.*` messages translate.
 */
export async function uploadUserImage(
  file: File,
  purpose: "CONTENT" | "AVATAR",
): Promise<UserUploadResult> {
  if (!isUserImageType(file.type)) return { ok: false, error: "unsupportedType" };
  if (file.size === 0) return { ok: false, error: "invalidImage" };
  try {
    const sign = await postJson("/api/me/media/sign", { size: file.size, type: file.type });
    const path = field(sign.data, "path");
    const signedUrl = field(sign.data, "signedUrl");
    if (!sign.ok || typeof path !== "string" || typeof signedUrl !== "string") {
      return { ok: false, error: errorCode(sign.data) };
    }
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", file);
    const put = await fetch(signedUrl, { method: "PUT", body });
    if (!put.ok) return { ok: false, error: put.status === 413 ? "imageTooLarge" : "serverError" };

    const done = await postJson("/api/me/media", { path, name: file.name, purpose });
    const uploaded = uploadedImage(done.data);
    return done.ok && uploaded
      ? { ok: true, file: uploaded }
      : { ok: false, error: errorCode(done.data) };
  } catch {
    return { ok: false, error: "serverError" };
  }
}
