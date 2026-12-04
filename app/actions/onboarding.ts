"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/guards";
import { actorOf } from "@/lib/audit/record";
import { ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import {
  changeUsername as changeUsernameService,
  completeOnboarding as completeService,
} from "@/lib/users/service";

/**
 * Finishes onboarding for the signed-in user, then refreshes the session so the new
 * `app_metadata.onboarded` claim is in the token the proxy reads.
 */
export async function completeOnboarding(
  input: unknown,
): Promise<ActionResult<{ username: string }>> {
  try {
    const user = await requireUser();
    const result = await completeService(user, input);
    if (result.claimUpdated) {
      const client = createClient(await cookies());
      const { error } = await client.auth.refreshSession();
      if (error)
        console.error("[action:completeOnboarding] refresh failed:", error.code ?? error.status);
    }
    return ok({ username: result.profile.username ?? "" });
  } catch (error) {
    return toActionFailure(error, "completeOnboarding");
  }
}

const changeInput = z.object({ username: z.string().max(64) });

/** Changes the username after onboarding; the change cooldown applies to the user's own changes. */
export async function changeUsername(input: unknown): Promise<ActionResult<{ username: string }>> {
  try {
    const user = await requireUser({ onboarded: true });
    const { username } = changeInput.parse(input);
    const updated = await changeUsernameService(user, username, actorOf(user));
    return ok({ username: updated.username ?? "" });
  } catch (error) {
    return toActionFailure(error, "changeUsername");
  }
}
