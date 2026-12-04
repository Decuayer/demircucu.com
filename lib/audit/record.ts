import "server-only";
import { Prisma, type ActorType, type AuditOutcome, type Profile, type Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { consume, RATE_LIMITS } from "@/lib/rate-limit";
import type { RateLimitPolicy } from "@/lib/rate-limit/policies";
import type { AuditAction, AuditTarget } from "./actions";
import { requestContext, type RequestContext } from "./context";
import { redact, type FieldChanges, type Json } from "./redact";

/**
 * The single audit writer (G7). Mutations write their records in the same transaction as the
 * change (`withAudit`), so a rolled-back mutation leaves no record. Denied attempts are written on
 * their own, sampled so a flood of attempts cannot flood the table.
 */

export interface AuditActor {
  id: string | null;
  type: ActorType;
  role: Role | null;
}

export function actorOf(profile: Pick<Profile, "id" | "role">): AuditActor {
  return {
    id: profile.id,
    type: profile.role === "USER" ? "USER" : "ADMIN",
    role: profile.role,
  };
}

export const ANONYMOUS_ACTOR: AuditActor = { id: null, type: "ANONYMOUS", role: null };

export interface AuditEntry {
  action: AuditAction;
  outcome?: AuditOutcome;
  targetType?: AuditTarget;
  targetId?: string | null;
  reason?: string | null;
  changes?: FieldChanges | null;
  metadata?: Record<string, unknown> | null;
}

type Tx = Prisma.TransactionClient;

function jsonInput(value: Json): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : value;
}

function toRow(
  actor: AuditActor,
  context: RequestContext,
  entry: AuditEntry,
): Prisma.AuditLogCreateManyInput {
  return {
    actorId: actor.id,
    actorType: actor.type,
    actorRole: actor.role,
    action: entry.action,
    outcome: entry.outcome ?? "SUCCESS",
    targetType: entry.targetType ?? null,
    targetId: entry.targetId ?? null,
    reason: entry.reason ? entry.reason.slice(0, 2000) : null,
    changes: entry.changes ? jsonInput(redact(entry.changes)) : Prisma.DbNull,
    metadata: entry.metadata ? jsonInput(redact(entry.metadata)) : Prisma.DbNull,
    requestId: context.requestId,
    ipAddress: context.ipAddress,
    userAgent: context.userAgent,
  };
}

/**
 * Runs `work` in a transaction and writes the audit entries it collected in the same
 * transaction, after the work succeeded.
 */
export async function withAudit<T>(
  actor: AuditActor,
  work: (tx: Tx, audit: (entry: AuditEntry) => void) => Promise<T>,
): Promise<T> {
  const context = await requestContext();
  return prisma.$transaction(async (tx) => {
    const entries: AuditEntry[] = [];
    const result = await work(tx, (entry) => entries.push(entry));
    if (entries.length > 0) {
      await tx.auditLog.createMany({ data: entries.map((entry) => toRow(actor, context, entry)) });
    }
    return result;
  });
}

/**
 * A record that does not belong to a database mutation (sign-in, sign-out, a denied access).
 * With `sample`, at most the policy's limit of records per key and window is written, so a flood
 * of attempts cannot flood the table. Never throws: a failing audit write must not change the
 * outcome of the request.
 */
export async function recordEvent(
  actor: AuditActor,
  entry: AuditEntry,
  options: { sample?: RateLimitPolicy } = {},
): Promise<void> {
  try {
    const context = await requestContext();
    if (options.sample) {
      const key = actor.id ?? context.ipAddress ?? "unknown";
      const sample = await consume(options.sample, key);
      if (!sample.allowed) return;
    }
    await prisma.auditLog.create({ data: toRow(actor, context, entry) });
  } catch (error) {
    console.error("[audit] record failed:", error instanceof Error ? error.name : "unknown");
  }
}

/** An access denied by a guard; sampled per actor (or IP address for anonymous visitors). */
export function recordDenied(
  actor: AuditActor,
  details: { reason: string; permission?: string },
): Promise<void> {
  return recordEvent(
    actor,
    {
      action: "auth.access_denied",
      outcome: "DENIED",
      targetType: details.permission ? "permission" : undefined,
      targetId: details.permission ?? null,
      reason: details.reason,
    },
    { sample: RATE_LIMITS.auditDenied },
  );
}
