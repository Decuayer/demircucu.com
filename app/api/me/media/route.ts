import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { imageQuotaUsage, readLimits } from "@/lib/quota/service";
import { downloadObject, deleteFileFromStorage } from "@/lib/supabase/storage";
import { isUserIncomingPath } from "@/lib/upload/policy";
import { ingestUserImage, listUserImages } from "@/lib/media/user-media";
import {
  jsonError,
  mediaFailure,
  NO_STORE,
  userMediaGate,
  userMediaStore,
} from "@/lib/media/user-routes";

/** Image processing takes a few seconds; well inside the plan's limit. */
export const maxDuration = 60;

/** The signed-in user's own images and quota usage (the image picker). Nobody else's. */
export async function GET(request: NextRequest) {
  const gate = await userMediaGate(request.headers, undefined, { requireSameOrigin: false });
  if (!gate.ok) return gate.response;
  const [images, quota] = await Promise.all([
    listUserImages(gate.user.id),
    prisma.$transaction((tx) => imageQuotaUsage(tx, gate.user.id)),
  ]);
  return NextResponse.json({ images, quota }, { headers: NO_STORE });
}

const completeSchema = z.object({
  path: z.string().max(200),
  name: z.string().max(1000),
  purpose: z.enum(["CONTENT", "AVATAR"]).default("CONTENT"),
});

/**
 * Step 2 of a user upload (step 1: POST /api/me/media/sign): the object the browser put into
 * `incoming/<userId>.<uuid>` is verified, processed and stored; the incoming object is always
 * removed. A path issued to another user is refused.
 */
export async function POST(request: NextRequest) {
  const gate = await userMediaGate(request.headers);
  if (!gate.ok) return gate.response;
  const parsed = completeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !isUserIncomingPath(parsed.data.path, gate.user.id)) {
    return jsonError("invalidInput", 400);
  }
  const incoming = parsed.data.path;
  try {
    const limits = await readLimits(prisma);
    const download = await downloadObject(incoming, limits.maxImageBytes);
    if (!download.ok) {
      return download.reason === "tooLarge"
        ? mediaFailure("imageTooLarge")
        : jsonError("invalidInput", 400);
    }
    const result = await ingestUserImage(
      {
        owner: gate.user,
        original: Buffer.from(download.bytes),
        name: parsed.data.name,
        purpose: parsed.data.purpose,
      },
      { store: userMediaStore },
    );
    if (!result.ok) return mediaFailure(result.reason);
    return NextResponse.json({ file: result.file, reused: result.reused }, { headers: NO_STORE });
  } catch (failure) {
    console.error("[api/me/media]", failure instanceof Error ? failure.name : "unknown");
    return jsonError("serverError", 500);
  } finally {
    await deleteFileFromStorage(incoming);
  }
}
