import "server-only";
import { after } from "next/server";
import type {
  NotificationChannelKind,
  NotificationDelivery,
  NotificationEvent,
  Profile,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/auth/permissions";
import { isBanned } from "@/lib/auth/account";
import { absoluteUrl } from "@/lib/env/app-url";
import { getEmailSender, type EmailSender } from "@/lib/email";
import { digestEmail } from "@/lib/email/templates/notification";
import {
  EVENTS,
  SECTION_PERMISSION,
  isEventType,
  type EventType,
  type ResolvedEvent,
} from "./catalog";
import { emailChannel } from "./channels/email";
import type { DeliveryResult, NotificationChannel, NotificationMessage } from "./channels/types";
import { deliveryChannel } from "./config";
import { eventTexts } from "./messages";
import {
  channelSettings,
  isDelivered,
  loadPreferences,
  minutesUntilQuietEnds,
  type RecipientPreferences,
} from "./preferences";

/**
 * The dispatcher (G6): turns an outbox event into in-app notifications and channel deliveries,
 * following each recipient's preferences, then attempts the deliveries.
 *
 * - Runs once per event: a claim (`dispatchedAt` set where it is null) keeps `after()` and the
 *   daily job from both handling it; a failure releases the claim for the next run.
 * - Deliveries are unique per event, recipient and channel (`idempotencyKey`).
 * - A channel that is not configured records the delivery as SKIPPED; it never fails.
 * - Failed deliveries are retried with exponential backoff up to MAX_ATTEMPTS by the daily job;
 *   the admin can retry one by hand.
 */

export const MAX_ATTEMPTS = 5;
const LOCALE = "tr";

type Recipient = Pick<
  Profile,
  | "id"
  | "email"
  | "role"
  | "bannedAt"
  | "bannedUntil"
  | "onboardingCompletedAt"
  | "usernameConfirmedAt"
  | "username"
>;

export interface DispatchDeps {
  channels?: Partial<Record<NotificationChannelKind, NotificationChannel>>;
  sender?: EmailSender;
  now?: () => Date;
}

/** Backoff before attempt n+1: 5, 10, 20, 40 minutes. */
export function nextAttemptAt(attempts: number, now: Date): Date {
  return new Date(now.getTime() + 5 * 60_000 * 2 ** Math.max(0, attempts - 1));
}

async function channelFor(
  kind: NotificationChannelKind,
  deps: DispatchDeps,
): Promise<NotificationChannel | null> {
  const given = deps.channels?.[kind];
  if (given) return given;
  if (kind === "EMAIL") return emailChannel(deps.sender ?? getEmailSender());
  if (kind === "SMS" || kind === "WHATSAPP") return deliveryChannel(kind);
  return null;
}

async function recipientsOf(type: EventType, resolved: ResolvedEvent): Promise<Recipient[]> {
  const definition = EVENTS[type];
  const select = {
    id: true,
    email: true,
    role: true,
    bannedAt: true,
    bannedUntil: true,
    onboardingCompletedAt: true,
    usernameConfirmedAt: true,
    username: true,
  } as const;
  if (definition.recipients.kind === "author") {
    const postId = resolved.payload.postId;
    if (typeof postId !== "string") return [];
    const post = await prisma.blogPost.findUnique({
      where: { id: postId },
      select: { author: { select } },
    });
    return post?.author && !isBanned(post.author) ? [post.author] : [];
  }
  const staff = await prisma.profile.findMany({
    where: { role: { in: ["ADMIN", "MODERATOR"] } },
    select,
  });
  const permission = SECTION_PERMISSION[definition.section];
  return staff.filter((profile) => hasPermission(profile.role, permission) && !isBanned(profile));
}

/** Texts and details of one event for one channel (details only for e-mail to staff). */
async function render(
  event: NotificationEvent,
  type: EventType,
  resolved: ResolvedEvent,
  withDetails: boolean,
): Promise<NotificationMessage> {
  const texts = eventTexts(type, LOCALE, resolved.params);
  const message: NotificationMessage = {
    eventType: type,
    severity: event.severity,
    locale: LOCALE,
    title: texts.title,
    summary: texts.summary,
    link: absoluteUrl(`/${LOCALE}${resolved.link}`),
    idempotencyKey: event.id,
  };
  if (
    withDetails &&
    type === "contact_message.received" &&
    typeof resolved.payload.messageId === "string"
  ) {
    const contact = await prisma.contactMessage.findUnique({
      where: { id: resolved.payload.messageId },
    });
    if (contact) {
      message.details = [
        `${contact.name} <${contact.email}>`,
        ...(contact.subject ? [contact.subject] : []),
        contact.message,
      ];
      message.replyTo = contact.email;
    }
  }
  return message;
}

async function recordAttempt(
  delivery: NotificationDelivery,
  result: DeliveryResult,
  now: Date,
): Promise<NotificationDelivery> {
  const attempts = delivery.attempts + 1;
  if (result.status === "sent") {
    return prisma.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "SENT",
        attempts,
        sentAt: now,
        providerMessageId: result.providerMessageId,
        lastError: null,
        nextAttemptAt: null,
      },
    });
  }
  if (result.status === "skipped") {
    return prisma.notificationDelivery.update({
      where: { id: delivery.id },
      data: {
        status: "SKIPPED",
        attempts,
        skipReason: result.reason.slice(0, 100),
        nextAttemptAt: null,
      },
    });
  }
  const again = result.retryable && attempts < MAX_ATTEMPTS;
  return prisma.notificationDelivery.update({
    where: { id: delivery.id },
    data: {
      status: "FAILED",
      attempts,
      lastError: result.error.slice(0, 500),
      nextAttemptAt: again ? nextAttemptAt(attempts, now) : null,
    },
  });
}

/** Sends one delivery now through its channel. */
export async function attemptDelivery(
  delivery: NotificationDelivery,
  deps: DispatchDeps = {},
): Promise<NotificationDelivery> {
  const now = deps.now?.() ?? new Date();
  const event = await prisma.notificationEvent.findUnique({ where: { id: delivery.eventId } });
  if (!event || !isEventType(event.type)) {
    return recordAttempt(delivery, { status: "skipped", reason: "unknownEvent" }, now);
  }
  const recipient = delivery.recipientId
    ? await prisma.profile.findUnique({
        where: { id: delivery.recipientId },
        select: { id: true, email: true },
      })
    : null;
  if (!recipient) return recordAttempt(delivery, { status: "skipped", reason: "noRecipient" }, now);
  const channel = await channelFor(delivery.channel, deps);
  if (!channel || !(await channel.isConfigured())) {
    return recordAttempt(delivery, { status: "skipped", reason: "unconfigured" }, now);
  }
  const resolved = EVENTS[event.type].resolve(event.payload);
  const message = await render(event, event.type, resolved, delivery.channel === "EMAIL");
  message.idempotencyKey = delivery.idempotencyKey;
  let result: DeliveryResult;
  try {
    result = await channel.send(message, { profileId: recipient.id, email: recipient.email });
  } catch (error) {
    result = {
      status: "failed",
      error: error instanceof Error ? error.name : "unknown",
      retryable: true,
    };
  }
  return recordAttempt(delivery, result, now);
}

async function notifyInApp(
  event: NotificationEvent,
  type: EventType,
  resolved: ResolvedEvent,
  recipientId: string,
  now: Date,
) {
  const params = resolved.params;
  if (resolved.groupKey) {
    const settings = await prisma.platformSettings.findUnique({
      where: { id: "main" },
      select: { notificationGroupMinutes: true },
    });
    const since = new Date(now.getTime() - (settings?.notificationGroupMinutes ?? 15) * 60_000);
    const open = await prisma.notification.findFirst({
      where: { recipientId, groupKey: resolved.groupKey, readAt: null, updatedAt: { gte: since } },
      orderBy: { updatedAt: "desc" },
    });
    if (open) {
      await prisma.notification.update({
        where: { id: open.id },
        data: { count: { increment: 1 }, eventId: event.id, params, link: resolved.link },
      });
      return;
    }
  }
  await prisma.notification.create({
    data: {
      recipientId,
      eventId: event.id,
      type,
      severity: event.severity,
      groupKey: resolved.groupKey,
      params,
      link: resolved.link,
    },
  });
}

/** The day a digest belongs to (Europe/Istanbul), "2026-12-05". */
function digestDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(now);
}

async function planDeliveries(
  event: NotificationEvent,
  type: EventType,
  recipient: Recipient,
  prefs: RecipientPreferences | undefined,
  now: Date,
): Promise<NotificationDelivery[]> {
  const definition = EVENTS[type];
  const planned: NotificationDelivery[] = [];
  for (const channel of ["EMAIL", "SMS", "WHATSAPP"] as const) {
    if (!isDelivered(prefs, type, channel)) continue;
    const settings = channelSettings(prefs, channel);
    const critical = definition.severity === "CRITICAL";
    const digest = channel === "EMAIL" && !critical && settings.emailMode === "DAILY_DIGEST";
    const quiet = channel !== "EMAIL" && !critical ? minutesUntilQuietEnds(settings, now) : 0;
    const idempotencyKey = `${event.id}:${recipient.id}:${channel}`;
    const delivery = await prisma.notificationDelivery.upsert({
      where: { idempotencyKey },
      create: {
        eventId: event.id,
        recipientId: recipient.id,
        channel,
        idempotencyKey,
        digestKey: digest ? `${recipient.id}:${digestDay(now)}` : null,
        nextAttemptAt: quiet > 0 ? new Date(now.getTime() + quiet * 60_000) : null,
      },
      update: {},
    });
    if (delivery.status === "PENDING" && !digest && quiet === 0) planned.push(delivery);
  }
  return planned;
}

/** Handles one event: notifications and deliveries for every recipient, then the attempts. */
export async function dispatchEvent(eventId: string, deps: DispatchDeps = {}): Promise<boolean> {
  const now = deps.now?.() ?? new Date();
  const claimed = await prisma.notificationEvent.updateMany({
    where: { id: eventId, dispatchedAt: null },
    data: { dispatchedAt: now, dispatchAttempts: { increment: 1 } },
  });
  if (claimed.count === 0) return false;
  const event = await prisma.notificationEvent.findUniqueOrThrow({ where: { id: eventId } });
  try {
    if (!isEventType(event.type)) {
      await prisma.notificationEvent.update({
        where: { id: eventId },
        data: { lastError: "unknownEventType" },
      });
      return true;
    }
    const type = event.type;
    const resolved = EVENTS[type].resolve(event.payload);
    const recipients = (await recipientsOf(type, resolved)).filter(
      (recipient) => recipient.id !== event.actorId,
    );
    const prefs = await loadPreferences(recipients.map((recipient) => recipient.id));
    const toSend: NotificationDelivery[] = [];
    for (const recipient of recipients) {
      const own = prefs.get(recipient.id);
      if (EVENTS[type].recipients.kind === "staff" && isDelivered(own, type, "IN_APP")) {
        await notifyInApp(event, type, resolved, recipient.id, now);
      }
      toSend.push(...(await planDeliveries(event, type, recipient, own, now)));
    }
    for (const delivery of toSend) await attemptDelivery(delivery, deps);
    return true;
  } catch (error) {
    // Release the claim: the next run tries again (deliveries already planned are kept).
    await prisma.notificationEvent.update({
      where: { id: eventId },
      data: { dispatchedAt: null, lastError: error instanceof Error ? error.name : "unknown" },
    });
    console.error(
      "[notifications] dispatch failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  }
}

/** Dispatches events after the response, so the request never waits for e-mail or SMS. */
export function dispatchAfterResponse(eventIds: (string | null | undefined)[]): void {
  const ids = eventIds.filter((id): id is string => typeof id === "string");
  if (ids.length === 0) return;
  after(async () => {
    for (const id of ids) await dispatchEvent(id);
  });
}

// --- jobs ----------------------------------------------------------------------------------

/** Events not dispatched yet (a lost `after()`, a released claim). */
export async function dispatchPending(deadline: number, deps: DispatchDeps = {}): Promise<number> {
  const events = await prisma.notificationEvent.findMany({
    where: { dispatchedAt: null, dispatchAttempts: { lt: MAX_ATTEMPTS } },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: { id: true },
  });
  let handled = 0;
  for (const event of events) {
    if (Date.now() > deadline) break;
    if (await dispatchEvent(event.id, deps)) handled++;
  }
  return handled;
}

/** Deliveries waiting for a retry or for the end of quiet hours. */
export async function retryDue(deadline: number, deps: DispatchDeps = {}): Promise<number> {
  const now = deps.now?.() ?? new Date();
  const due = await prisma.notificationDelivery.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      digestKey: null,
      attempts: { lt: MAX_ATTEMPTS },
      nextAttemptAt: { lte: now },
    },
    orderBy: { nextAttemptAt: "asc" },
    take: 200,
  });
  let attempted = 0;
  for (const delivery of due) {
    if (Date.now() > deadline) break;
    await attemptDelivery(delivery, deps);
    attempted++;
  }
  return attempted;
}

/** One e-mail per recipient with the day's digest deliveries; marks them sent or failed. */
export async function sendDigests(deadline: number, deps: DispatchDeps = {}): Promise<number> {
  const now = deps.now?.() ?? new Date();
  const pending = await prisma.notificationDelivery.findMany({
    where: { status: "PENDING", digestKey: { not: null }, channel: "EMAIL" },
    orderBy: { createdAt: "asc" },
    take: 1000,
    include: { event: true, recipient: { select: { id: true, email: true } } },
  });
  const byRecipient = new Map<string, typeof pending>();
  for (const delivery of pending) {
    if (!delivery.recipientId) continue;
    byRecipient.set(delivery.recipientId, [
      ...(byRecipient.get(delivery.recipientId) ?? []),
      delivery,
    ]);
  }
  const channel = await channelFor("EMAIL", deps);
  let sent = 0;
  for (const [recipientId, items] of byRecipient) {
    if (Date.now() > deadline) break;
    const email = items[0]?.recipient?.email;
    const messages: NotificationMessage[] = [];
    for (const item of items) {
      if (!isEventType(item.event.type)) continue;
      messages.push(
        await render(
          item.event,
          item.event.type,
          EVENTS[item.event.type].resolve(item.event.payload),
          false,
        ),
      );
    }
    let result: DeliveryResult;
    if (!channel || !(await channel.isConfigured()) || !email || messages.length === 0) {
      result = { status: "skipped", reason: "unconfigured" };
    } else {
      const sender = deps.sender ?? getEmailSender();
      const rendered = digestEmail(LOCALE, messages, absoluteUrl(`/${LOCALE}/admin/notifications`));
      const outcome = await sender.send({
        to: [email],
        ...rendered,
        idempotencyKey: `digest:${recipientId}:${digestDay(now)}:${items.length}`,
      });
      result =
        outcome.status === "sent"
          ? { status: "sent", providerMessageId: outcome.id }
          : outcome.status === "skipped"
            ? { status: "skipped", reason: "unconfigured" }
            : { status: "failed", error: outcome.code, retryable: outcome.retryable };
    }
    for (const item of items) {
      await recordAttempt(item, result, now);
      // A failed digest item is retried alone, as an instant e-mail, by `retryDue`.
      if (result.status === "failed") {
        await prisma.notificationDelivery.update({
          where: { id: item.id },
          data: { digestKey: null },
        });
      }
    }
    if (result.status === "sent") sent++;
  }
  return sent;
}
