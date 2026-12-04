import "server-only";
import type { Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { eventTexts } from "./messages";
import { attemptDelivery, MAX_ATTEMPTS, type DispatchDeps } from "./dispatch";

/**
 * Staff in-app notifications and the delivery log (G6). Every read and change is scoped to the
 * recipient: one admin never sees or marks another's notifications.
 */

const paramsSchema = z.record(z.string(), z.union([z.string(), z.number()])).catch({});

export const inboxQuerySchema = z.object({
  unread: z.boolean().optional(),
  /** Id of the last notification of the previous page. */
  cursor: z.string().max(64).optional(),
  take: z.number().int().min(1).max(100).default(30),
});

export async function listNotifications(
  recipientId: string,
  input: z.input<typeof inboxQuerySchema>,
  locale: "tr" | "en",
) {
  const query = inboxQuerySchema.parse(input);
  const rows = await prisma.notification.findMany({
    where: { recipientId, ...(query.unread ? { readAt: null } : {}) },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: query.take + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, query.take);
  return {
    items: page.map((row) => ({
      id: row.id,
      type: row.type,
      severity: row.severity,
      count: row.count,
      link: row.link,
      readAt: row.readAt,
      updatedAt: row.updatedAt,
      ...eventTexts(row.type, locale, paramsSchema.parse(row.params)),
    })),
    nextCursor: rows.length > query.take ? (page.at(-1)?.id ?? null) : null,
  };
}

export function unreadCount(recipientId: string): Promise<number> {
  return prisma.notification.count({ where: { recipientId, readAt: null } });
}

export const markSchema = z.object({ ids: z.array(z.string().max(64)).min(1).max(200) });

export async function markRead(
  recipientId: string,
  input: z.input<typeof markSchema>,
): Promise<number> {
  const { ids } = markSchema.parse(input);
  const result = await prisma.notification.updateMany({
    where: { recipientId, id: { in: ids }, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

export async function markAllRead(recipientId: string): Promise<number> {
  const result = await prisma.notification.updateMany({
    where: { recipientId, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count;
}

export const deliveryQuerySchema = z.object({
  channel: z.enum(["IN_APP", "EMAIL", "SMS", "WHATSAPP"]).optional(),
  status: z.enum(["PENDING", "SENT", "FAILED", "SKIPPED"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(50),
});

/** The delivery log: channel, status, attempts, the last error. No message contents. */
export async function listDeliveries(input: z.input<typeof deliveryQuerySchema>) {
  const query = deliveryQuerySchema.parse(input);
  const where = {
    ...(query.channel ? { channel: query.channel } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.notificationDelivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        channel: true,
        status: true,
        attempts: true,
        lastError: true,
        skipReason: true,
        nextAttemptAt: true,
        sentAt: true,
        createdAt: true,
        recipientId: true,
        event: { select: { type: true, severity: true } },
      },
    }),
    prisma.notificationDelivery.count({ where }),
  ]);
  return { rows, total, page: query.page, pageSize: query.pageSize };
}

/** The admin's "retry" button: attempts a failed delivery now, with a fresh attempt budget. */
export async function retryDelivery(
  admin: Pick<Profile, "id" | "role">,
  deliveryId: string,
  deps: DispatchDeps = {},
) {
  const delivery = await prisma.notificationDelivery.findUnique({ where: { id: deliveryId } });
  if (!delivery || delivery.status !== "FAILED") return null;
  const reset = await prisma.notificationDelivery.update({
    where: { id: deliveryId },
    data: { attempts: Math.min(delivery.attempts, MAX_ATTEMPTS - 1), nextAttemptAt: null },
  });
  const result = await attemptDelivery(reset, deps);
  await withAudit(actorOf(admin), async (_tx, audit) => {
    audit({
      action: "notification.delivery_retried",
      outcome: result.status === "SENT" ? "SUCCESS" : "FAILURE",
      targetType: "notification_delivery",
      targetId: deliveryId,
      metadata: { channel: delivery.channel, status: result.status },
    });
  });
  return result;
}
