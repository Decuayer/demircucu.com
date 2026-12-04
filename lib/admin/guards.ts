import "server-only";
import type { Prisma, Profile, Role } from "@prisma/client";
import { AdminRuleError } from "./errors";

export { AdminRuleError, type AdminRuleFailure } from "./errors";

/** Admins that are not banned: the ones who can still run the site. */
export async function activeAdminCount(
  tx: Pick<Prisma.TransactionClient, "profile">,
): Promise<number> {
  return tx.profile.count({
    where: { role: "ADMIN", OR: [{ bannedAt: null }, { bannedUntil: { lte: new Date() } }] },
  });
}

/**
 * The last active admin can never be demoted, banned or deleted, and nobody bans themselves.
 * Call inside the transaction that makes the change, after locking the target row.
 */
export async function protectAdmins(
  tx: Pick<Prisma.TransactionClient, "profile">,
  actor: Pick<Profile, "id">,
  target: Pick<Profile, "id" | "role">,
  change: { kind: "ban" | "delete" } | { kind: "role"; to: Role },
): Promise<void> {
  if (change.kind === "ban" && actor.id === target.id) throw new AdminRuleError("selfBan");
  const losesAdmin = target.role === "ADMIN" && (change.kind !== "role" || change.to !== "ADMIN");
  if (losesAdmin && (await activeAdminCount(tx)) <= 1) throw new AdminRuleError("lastAdmin");
}
