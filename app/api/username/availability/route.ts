import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth/guards";
import { AuthorizationError } from "@/lib/auth/errors";
import { clientIp, consumeAll, RATE_LIMITS } from "@/lib/rate-limit";
import { checkUsernameAvailability } from "@/lib/users/service";

const querySchema = z.object({ username: z.string().min(1).max(64) });

/**
 * Live username check for onboarding and the profile page (the browser debounces it). Signed-in
 * users only and rate limited per user and IP; the answer is `{ available, reason? }` and says
 * nothing else about the account holding a name.
 */
export async function GET(request: NextRequest) {
  const noStore = { "cache-control": "private, no-store" };
  let user;
  try {
    user = await requireUser();
  } catch (failure) {
    if (failure instanceof AuthorizationError) {
      return NextResponse.json(
        { error: failure.code },
        { status: failure.status, headers: noStore },
      );
    }
    throw failure;
  }

  const limit = await consumeAll([
    [RATE_LIMITS.usernameCheckPerUser, user.id],
    [RATE_LIMITS.usernameCheckPerIp, await clientIp()],
  ]);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "rateLimited" },
      { status: 429, headers: { ...noStore, "retry-after": String(limit.retryAfter) } },
    );
  }

  const parsed = querySchema.safeParse({ username: request.nextUrl.searchParams.get("username") });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalidInput" }, { status: 400, headers: noStore });
  }
  const result = await checkUsernameAvailability(parsed.data.username, user);
  return NextResponse.json(result, { headers: noStore });
}
