import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { RATE_LIMITS } from "@/lib/rate-limit";
import { importUserImageFromUrl } from "@/lib/media/user-media";
import {
  jsonError,
  mediaFailure,
  NO_STORE,
  userMediaGate,
  userMediaStore,
} from "@/lib/media/user-routes";

/** Download, processing and storage of one image. */
export const maxDuration = 60;

const importSchema = z.object({ url: z.string().max(2048) });

/**
 * Adds an image from a URL: downloaded on the server through the SSRF guard, processed like an
 * upload and stored in our bucket; the original URL is never rendered.
 */
export async function POST(request: NextRequest) {
  const gate = await userMediaGate(request.headers, RATE_LIMITS.userMediaImportPerUser);
  if (!gate.ok) return gate.response;
  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("invalidInput", 400);
  try {
    const result = await importUserImageFromUrl(
      { owner: gate.user, url: parsed.data.url, purpose: "CONTENT" },
      { store: userMediaStore },
    );
    if (!result.ok) return mediaFailure(result.reason);
    return NextResponse.json({ file: result.file, reused: result.reused }, { headers: NO_STORE });
  } catch (failure) {
    console.error("[api/me/media/import]", failure instanceof Error ? failure.name : "unknown");
    return jsonError("serverError", 500);
  }
}
