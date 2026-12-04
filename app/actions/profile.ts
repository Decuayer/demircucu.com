"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/guards";
import { isOnboarded } from "@/lib/auth/account";
import { actorOf, recordEvent } from "@/lib/audit/record";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import { id as idSchema } from "@/lib/validation/common";
import { authErrorCode } from "@/lib/auth/error-map";
import { setOnboardedClaim } from "@/lib/users/service";
import * as profiles from "@/lib/users/profile";

/** The signed-in user's own profile (G10). Thin wrappers over lib/users/profile.ts. */

export async function updateProfileDetails(input: unknown): Promise<ActionResult> {
  try {
    await profiles.updateProfileDetails(await requireUser(), input);
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateProfileDetails");
  }
}

export async function setAvatar(mediaId: unknown): Promise<ActionResult<{ path: string }>> {
  try {
    const path = await profiles.setAvatar(await requireUser(), idSchema.parse(mediaId));
    return path ? ok({ path }) : fail("notFound");
  } catch (error) {
    return toActionFailure(error, "setAvatar");
  }
}

export async function removeAvatar(): Promise<ActionResult> {
  try {
    await profiles.removeAvatar(await requireUser());
    return ok();
  } catch (error) {
    return toActionFailure(error, "removeAvatar");
  }
}

/** Ends every other session of the account; this device stays signed in. */
export async function signOutOtherSessions(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    const client = createClient(await cookies());
    const { error } = await client.auth.signOut({ scope: "others" });
    if (error) return fail(authErrorCode(error));
    await recordEvent(actorOf(user), {
      action: "auth.other_sessions_revoked",
      targetType: "user",
      targetId: user.id,
    });
    return ok();
  } catch (error) {
    return toActionFailure(error, "signOutOtherSessions");
  }
}

/**
 * For a session token that missed the `onboarded` claim although the profile is done (a failed
 * claim update): writes the claim again and refreshes the session, so the proxy stops sending
 * the user to the onboarding page.
 */
export async function resumeOnboardedSession(): Promise<ActionResult> {
  try {
    const user = await requireUser();
    if (!isOnboarded(user)) return fail("onboardingRequired");
    if (await setOnboardedClaim(user.id, true)) {
      const { error } = await createClient(await cookies()).auth.refreshSession();
      if (error)
        console.error(
          "[action:resumeOnboardedSession] refresh failed:",
          error.code ?? error.status,
        );
    }
    return ok();
  } catch (error) {
    return toActionFailure(error, "resumeOnboardedSession");
  }
}

export async function completeEditorTour(): Promise<ActionResult> {
  try {
    await profiles.markEditorTourDone((await requireUser()).id);
    return ok();
  } catch (error) {
    return toActionFailure(error, "completeEditorTour");
  }
}
