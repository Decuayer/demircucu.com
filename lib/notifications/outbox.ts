import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EVENTS, type EventPayload, type EventType } from "./catalog";

/**
 * Outbox (G6): an event is written in the same transaction as the change that caused it, so a
 * rolled-back change leaves no notification. The dispatcher turns it into notifications and
 * deliveries after the response (`after()`), and the daily job picks up anything left over.
 */
export async function emitEvent<T extends EventType>(
  tx: Pick<Prisma.TransactionClient, "notificationEvent">,
  type: T,
  payload: EventPayload<T>,
  meta: { actorId?: string | null; targetType?: string; targetId?: string | null } = {},
): Promise<string> {
  const definition = EVENTS[type];
  const resolved = definition.resolve(payload);
  const event = await tx.notificationEvent.create({
    data: {
      type,
      severity: definition.severity,
      payload: resolved.payload,
      actorId: meta.actorId ?? null,
      targetType: meta.targetType ?? null,
      targetId: meta.targetId ?? null,
      groupKey: resolved.groupKey,
    },
    select: { id: true },
  });
  return event.id;
}

/** An event outside any mutation (a failed job, a burst of failed sign-ins). */
export function emitStandalone<T extends EventType>(
  type: T,
  payload: EventPayload<T>,
  meta?: Parameters<typeof emitEvent>[3],
): Promise<string> {
  return emitEvent(prisma, type, payload, meta);
}
