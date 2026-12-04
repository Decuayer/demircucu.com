"use server";

import { z } from "zod";
import { requirePermission, requireUser } from "@/lib/auth/guards";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import * as inbox from "@/lib/notifications/inbox";
import * as preferences from "@/lib/notifications/preferences";
import * as channels from "@/lib/notifications/config";
import { localeSchema } from "@/lib/validation/auth";

/**
 * Notification actions (G6). The inbox and preferences belong to the signed-in staff member
 * (`admin.access`); channel settings and the delivery log need `notifications.manage` (ADMIN).
 */

export async function listMyNotifications(
  input: unknown,
  locale: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof inbox.listNotifications>>>> {
  try {
    const user = await requirePermission("admin.access");
    return ok(
      await inbox.listNotifications(
        user.id,
        inbox.inboxQuerySchema.parse(input),
        localeSchema.parse(locale),
      ),
    );
  } catch (error) {
    return toActionFailure(error, "listMyNotifications");
  }
}

export async function markNotificationsRead(
  input: unknown,
): Promise<ActionResult<{ count: number }>> {
  try {
    const user = await requirePermission("admin.access");
    return ok({ count: await inbox.markRead(user.id, inbox.markSchema.parse(input)) });
  } catch (error) {
    return toActionFailure(error, "markNotificationsRead");
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult<{ count: number }>> {
  try {
    const user = await requirePermission("admin.access");
    return ok({ count: await inbox.markAllRead(user.id) });
  } catch (error) {
    return toActionFailure(error, "markAllNotificationsRead");
  }
}

export async function updateNotificationPreference(input: unknown): Promise<ActionResult> {
  try {
    const user = await requirePermission("admin.access");
    await preferences.updatePreference(user, preferences.preferenceChangeSchema.parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateNotificationPreference");
  }
}

/** An author's only choice: e-mails about their posts' review decisions (G10). */
export async function setBlogStatusEmails(enabled: unknown): Promise<ActionResult> {
  try {
    const user = await requireUser();
    await preferences.updatePreference(user, {
      kind: "event",
      eventType: "blog.author_status_changed",
      channel: "EMAIL",
      enabled: z.boolean().parse(enabled),
    });
    return ok();
  } catch (error) {
    return toActionFailure(error, "setBlogStatusEmails");
  }
}

export async function saveNotificationChannel(
  channel: unknown,
  input: unknown,
): Promise<ActionResult<{ channel: channels.ChannelView }>> {
  try {
    const admin = await requirePermission("notifications.manage");
    return ok({ channel: await channels.saveChannelConfig(admin, channel, input) });
  } catch (error) {
    return toActionFailure(error, "saveNotificationChannel");
  }
}

export async function testNotificationChannel(
  channel: unknown,
): Promise<ActionResult<{ ok: boolean; error: string | null }>> {
  try {
    const admin = await requirePermission("notifications.manage");
    return ok(await channels.testChannel(admin, channel));
  } catch (error) {
    return toActionFailure(error, "testNotificationChannel");
  }
}

export async function setNotificationChannelEnabled(
  channel: unknown,
  enabled: unknown,
): Promise<ActionResult> {
  try {
    const admin = await requirePermission("notifications.manage");
    await channels.setChannelEnabled(admin, channel, z.boolean().parse(enabled));
    return ok();
  } catch (error) {
    return toActionFailure(error, "setNotificationChannelEnabled");
  }
}

export async function clearNotificationChannel(channel: unknown): Promise<ActionResult> {
  try {
    const admin = await requirePermission("notifications.manage");
    await channels.clearChannelConfig(admin, channel);
    return ok();
  } catch (error) {
    return toActionFailure(error, "clearNotificationChannel");
  }
}

export async function retryNotificationDelivery(
  deliveryId: unknown,
): Promise<ActionResult<{ status: string }>> {
  try {
    const admin = await requirePermission("notifications.manage");
    const result = await inbox.retryDelivery(admin, z.string().min(1).max(64).parse(deliveryId));
    return result ? ok({ status: result.status }) : fail("notFound");
  } catch (error) {
    return toActionFailure(error, "retryNotificationDelivery");
  }
}
