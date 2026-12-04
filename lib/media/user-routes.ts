import "server-only";
import { NextResponse } from "next/server";
import type { Profile } from "@prisma/client";
import { authorizeUserRoute } from "@/lib/auth/route";
import { isSameOrigin } from "@/lib/http/same-origin";
import { consumeAll, RATE_LIMITS } from "@/lib/rate-limit";
import type { RateLimitPolicy } from "@/lib/rate-limit/policies";
import { deleteFileFromStorage, putObject } from "@/lib/supabase/storage";
import type { UserMediaFailure, UserMediaStore } from "./user-media";

/** Storage for users' images (the public `media` bucket, content-addressed paths). */
export const userMediaStore: UserMediaStore = { put: putObject, remove: deleteFileFromStorage };

export const NO_STORE = { "cache-control": "private, no-store" } as const;

export const jsonError = (error: string, status: number) =>
  NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * The common gate of the user media endpoints: same origin, a signed-in, confirmed, onboarded,
 * not banned user (the requirements for writing posts), and a per-user rate limit.
 */
export async function userMediaGate(
  headers: Headers,
  policy: RateLimitPolicy = RATE_LIMITS.userMediaPerUser,
  options: { requireSameOrigin: boolean } = { requireSameOrigin: true },
): Promise<{ ok: true; user: Profile } | { ok: false; response: NextResponse }> {
  if (options.requireSameOrigin && !isSameOrigin(headers)) {
    return { ok: false, response: jsonError("forbidden", 403) };
  }
  const authorization = await authorizeUserRoute({ emailVerified: true, onboarded: true });
  if (!authorization.ok) return { ok: false, response: authorization.response };
  const limit = await consumeAll([[policy, authorization.profile.id]]);
  if (!limit.allowed) return { ok: false, response: jsonError("rateLimited", 429) };
  return { ok: true, user: authorization.profile };
}

const STATUS: Record<UserMediaFailure, number> = {
  unsupportedType: 415,
  invalidImage: 415,
  tooLarge: 413,
  imageTooLarge: 413,
  dailyImageLimit: 429,
  storageQuotaExceeded: 413,
  blockedUrl: 400,
  fetchFailed: 502,
};

export const mediaFailure = (reason: UserMediaFailure) => jsonError(reason, STATUS[reason]);
