import "server-only";
import { Prisma, type Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit, type AuditActor } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { getSupabaseAdmin } from "@/lib/supabase/storage";
import { isReservedUsername } from "./reserved-usernames";
import { isValidUsernameFormat, USERNAME_MAX, USERNAME_MIN } from "./username";
import { UsernameError } from "./errors";

/**
 * Usernames and onboarding (G1, G2). Availability, the change cooldown and the reserved words
 * live here; actions and route handlers only authenticate, validate and call.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Format and reserved words; ADMIN profiles may use reserved names (the owner's own). */
export function usernameInputSchema(options: { allowReserved: boolean }) {
  return z
    .string()
    .trim()
    .toLowerCase()
    .min(USERNAME_MIN, { error: "usernameTooShort" })
    .max(USERNAME_MAX, { error: "usernameTooLong" })
    .refine(isValidUsernameFormat, { error: "usernameInvalid" })
    .refine((value) => options.allowReserved || !isReservedUsername(value), {
      error: "usernameReserved",
    });
}

export type UsernameAvailability =
  | { available: true; username: string }
  | { available: false; reason: "invalid" | "reserved" | "taken" };

/**
 * Live availability check. The answer says only whether the name can be taken and why not; it
 * never reveals anything else about the account that holds it.
 */
export async function checkUsernameAvailability(
  raw: string,
  viewer: Pick<Profile, "id" | "role">,
  db: Pick<Prisma.TransactionClient, "profile"> = prisma,
): Promise<UsernameAvailability> {
  const username = raw.trim().toLowerCase();
  if (!isValidUsernameFormat(username)) return { available: false, reason: "invalid" };
  if (viewer.role !== "ADMIN" && isReservedUsername(username)) {
    return { available: false, reason: "reserved" };
  }
  const holder = await db.profile.findUnique({ where: { username }, select: { id: true } });
  if (holder && holder.id !== viewer.id) return { available: false, reason: "taken" };
  return { available: true, username };
}

function isUsernameConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002" &&
    JSON.stringify(error.meta ?? {}).includes("username")
  );
}

async function cooldownDays(tx: Prisma.TransactionClient): Promise<number> {
  const settings = await tx.platformSettings.findUnique({
    where: { id: "main" },
    select: { usernameCooldownDays: true },
  });
  return settings?.usernameCooldownDays ?? 30;
}

/**
 * Changes a confirmed username. The cooldown counts from the last change; the first change after
 * onboarding (no `usernameChangedAt` yet) is free. Admins may skip the cooldown for anyone.
 */
export async function changeUsername(
  target: Profile,
  rawUsername: string,
  actor: AuditActor,
  options: { bypassCooldown?: boolean; now?: Date } = {},
): Promise<Profile> {
  const now = options.now ?? new Date();
  const username = usernameInputSchema({
    allowReserved: target.role === "ADMIN" || actor.role === "ADMIN",
  }).parse(rawUsername);
  if (username === target.username) return target;
  try {
    return await withAudit(actor, async (tx, audit) => {
      if (target.usernameChangedAt && !options.bypassCooldown) {
        const waitUntil = target.usernameChangedAt.getTime() + (await cooldownDays(tx)) * DAY_MS;
        if (now.getTime() < waitUntil) throw new UsernameError("usernameCooldown");
      }
      const updated = await tx.profile.update({
        where: { id: target.id },
        data: {
          username,
          usernameChangedAt: now,
          usernameConfirmedAt: target.usernameConfirmedAt ?? now,
        },
      });
      audit({
        action: "user.username_changed",
        targetType: "user",
        targetId: target.id,
        changes: fieldChanges({ username: target.username }, { username }),
        metadata: options.bypassCooldown ? { cooldownBypassed: true } : null,
      });
      return updated;
    });
  } catch (error) {
    if (isUsernameConflict(error)) throw new UsernameError("usernameTaken");
    throw error;
  }
}

export const onboardingSchema = z.object({
  username: z.string().max(64),
  /** Full name; required when the provider sent none. */
  name: z.string().trim().max(80).optional(),
  displayNamePreference: z.enum(["FULL_NAME", "USERNAME"]),
});

export type OnboardingInput = z.input<typeof onboardingSchema>;

/**
 * Finishes onboarding: confirms (or replaces) the proposed username without starting the change
 * cooldown, fills a missing name and stores the display preference. Then marks the session token
 * (`app_metadata.onboarded`) so the proxy stops redirecting; the database stays the source of
 * truth for the guards, so a failed token update only costs an extra redirect.
 */
export async function completeOnboarding(
  profile: Profile,
  input: unknown,
  now: Date = new Date(),
): Promise<{ profile: Profile; claimUpdated: boolean }> {
  const data = onboardingSchema.parse(input);
  const username = usernameInputSchema({ allowReserved: profile.role === "ADMIN" }).parse(
    data.username,
  );
  const name = data.name?.replace(/[\u0000-\u001F\u007F]/g, "").trim() || profile.name?.trim();
  if (!name) {
    throw new z.ZodError([
      { code: "custom", path: ["name"], message: "required", input: data.name },
    ]);
  }

  let updated: Profile;
  try {
    updated = await withAudit(actorOf(profile), async (tx, audit) => {
      const next = await tx.profile.update({
        where: { id: profile.id },
        data: {
          username,
          name,
          displayNamePreference: data.displayNamePreference,
          usernameConfirmedAt: profile.usernameConfirmedAt ?? now,
          onboardingCompletedAt: profile.onboardingCompletedAt ?? now,
        },
      });
      audit({
        action: "auth.onboarding_completed",
        targetType: "user",
        targetId: profile.id,
        changes: fieldChanges(profile, next, ["username", "name", "displayNamePreference"]),
      });
      return next;
    });
  } catch (error) {
    if (isUsernameConflict(error)) throw new UsernameError("usernameTaken");
    throw error;
  }

  return { profile: updated, claimUpdated: await setOnboardedClaim(profile.id, true) };
}

/** Writes `app_metadata.onboarded` (server-only metadata, part of the session token). */
export async function setOnboardedClaim(userId: string, onboarded: boolean): Promise<boolean> {
  try {
    const { error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, {
      app_metadata: { onboarded },
    });
    if (error) {
      console.error("[users] onboarded claim update failed:", error.code ?? error.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error(
      "[users] onboarded claim update failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  }
}
