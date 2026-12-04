import "server-only";
import type { User } from "@supabase/supabase-js";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Same rule as the auth trigger: `name`, else `full_name`, control characters removed, 80 max. */
export function nameFromMetadata(metadata: Record<string, unknown> | undefined): string | null {
  const pick = (key: string) => {
    const value = metadata?.[key];
    return typeof value === "string" ? value.replace(/[\u0000-\u001F\u007F]/g, "").trim() : "";
  };
  const name = (pick("name") || pick("full_name")).slice(0, 80).trim();
  return name || null;
}

/**
 * The profile of a signed-in Auth user, created when the auth.users trigger could not create it
 * (the trigger never blocks a sign-up, it logs a warning instead). Idempotent: an existing
 * profile is returned unchanged. A leftover profile holding the same e-mail is not overwritten;
 * the user then stays without a profile and the conflict is logged for the admin.
 */
export async function ensureProfile(user: Pick<User, "id" | "email" | "user_metadata">) {
  const existing = await prisma.profile.findUnique({ where: { id: user.id } });
  if (existing) return existing;
  try {
    return await prisma.profile.create({
      data: {
        id: user.id,
        email: user.email ?? `${user.id}@users.invalid`,
        name: nameFromMetadata(user.user_metadata),
        role: "USER",
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // A concurrent request created it, or another profile holds the e-mail.
      const created = await prisma.profile.findUnique({ where: { id: user.id } });
      if (created) return created;
      console.error("[auth] profile repair blocked by an e-mail conflict");
      return null;
    }
    throw error;
  }
}
