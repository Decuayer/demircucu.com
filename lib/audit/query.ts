import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { escapeLike } from "@/lib/db/like";
import { AUDIT_ACTIONS, AUDIT_TARGETS } from "./actions";

/**
 * The audit log viewer's query (G7): filters on the indexed columns (time, actor, target,
 * action, outcome) and pages, newest first. Read-only: the table only takes inserts.
 */
export const auditQuerySchema = z.object({
  action: z.enum(AUDIT_ACTIONS).optional(),
  /** An action prefix such as "user." or "blog_post.". */
  area: z
    .string()
    .regex(/^[a-z_]+\.$/)
    .max(40)
    .optional(),
  actorId: z.string().max(64).optional(),
  targetType: z.enum(AUDIT_TARGETS).optional(),
  targetId: z.string().max(128).optional(),
  outcome: z.enum(["SUCCESS", "FAILURE", "DENIED"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(10).max(200).default(50),
});
export type AuditQuery = z.input<typeof auditQuerySchema>;

export async function listAuditLog(input: AuditQuery) {
  const query = auditQuerySchema.parse(input);
  const where: Prisma.AuditLogWhereInput = {
    ...(query.action
      ? { action: query.action }
      : query.area
        ? { action: { startsWith: escapeLike(query.area) } }
        : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.targetId ? { targetId: query.targetId } : {}),
    ...(query.outcome ? { outcome: query.outcome } : {}),
    ...(query.from || query.to
      ? {
          occurredAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  // Actors by name for the table (records keep the id only; deleted accounts show the id).
  const actorIds = [...new Set(rows.map((row) => row.actorId).filter((id) => id !== null))];
  const actors = actorIds.length
    ? await prisma.profile.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, email: true, username: true },
      })
    : [];
  const byId = new Map(
    actors.map((actor) => [actor.id, actor.username ? `@${actor.username}` : actor.email]),
  );
  return {
    rows: rows.map((row) => ({
      ...row,
      actorLabel: row.actorId ? (byId.get(row.actorId) ?? null) : null,
    })),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}
export type AuditRow = Awaited<ReturnType<typeof listAuditLog>>["rows"][number];
