import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readLimits } from "@/lib/quota/service";
import { createIncomingUpload } from "@/lib/supabase/storage";
import { USER_IMAGE_TYPES } from "@/lib/media/user-image";
import { jsonError, mediaFailure, NO_STORE, userMediaGate } from "@/lib/media/user-routes";

const signSchema = z.object({
  size: z.number().int().positive(),
  type: z.enum(USER_IMAGE_TYPES),
});

/**
 * Step 1 of a user upload: a one-time URL for `incoming/<userId>.<uuid>`, so the file goes to
 * storage directly (larger than the function body limit). The declared type and size are only a
 * precheck; step 2 decides from the bytes.
 */
export async function POST(request: NextRequest) {
  const gate = await userMediaGate(request.headers);
  if (!gate.ok) return gate.response;
  const parsed = signSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("invalidInput", 400);
  const limits = await readLimits(prisma);
  if (parsed.data.size > limits.maxImageBytes) return mediaFailure("imageTooLarge");
  const upload = await createIncomingUpload(gate.user.id);
  if (!upload.ok) return jsonError("serverError", 502);
  return NextResponse.json(
    { path: upload.path, signedUrl: upload.signedUrl },
    { headers: NO_STORE },
  );
}
