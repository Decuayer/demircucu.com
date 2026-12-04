import "server-only";
import type {
  EmailDeliveryMode,
  NotificationChannelKind,
  NotificationSection,
  Profile,
} from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { CHANNELS, EVENTS, EVENT_TYPES, SECTIONS, isEventType, type EventType } from "./catalog";

/**
 * Notification preferences (G6): an event x channel matrix, section master switches and channel
 * settings (on/off, e-mail mode, quiet hours). Only choices that differ from the catalog's
 * defaults are stored, so a new event needs no migration and starts with its defaults.
 *
 * Resolution, for one recipient, event and channel: the channel switch, then the section switch,
 * then the event's own choice, then the catalog default.
 */

export interface ChannelSettings {
  enabled: boolean;
  emailMode: EmailDeliveryMode;
  quietStartMin: number | null;
  quietEndMin: number | null;
  timeZone: string;
}

export interface RecipientPreferences {
  events: Map<string, boolean>;
  sections: Map<NotificationSection, boolean>;
  channels: Map<NotificationChannelKind, ChannelSettings>;
}

const DEFAULT_CHANNEL: ChannelSettings = {
  enabled: true,
  emailMode: "INSTANT",
  quietStartMin: null,
  quietEndMin: null,
  timeZone: "Europe/Istanbul",
};

/** Stored overrides of many recipients, read in three queries. */
export async function loadPreferences(
  userIds: string[],
): Promise<Map<string, RecipientPreferences>> {
  const [events, sections, channels] = await Promise.all([
    prisma.notificationPreference.findMany({ where: { userId: { in: userIds } } }),
    prisma.notificationSectionSetting.findMany({ where: { userId: { in: userIds } } }),
    prisma.notificationChannelSetting.findMany({ where: { userId: { in: userIds } } }),
  ]);
  const result = new Map<string, RecipientPreferences>();
  for (const id of userIds)
    result.set(id, { events: new Map(), sections: new Map(), channels: new Map() });
  for (const row of events)
    result.get(row.userId)?.events.set(`${row.eventType}:${row.channel}`, row.enabled);
  for (const row of sections) result.get(row.userId)?.sections.set(row.section, row.enabled);
  for (const row of channels) {
    result.get(row.userId)?.channels.set(row.channel, {
      enabled: row.enabled ?? true,
      emailMode: row.emailMode ?? "INSTANT",
      quietStartMin: row.quietStartMin,
      quietEndMin: row.quietEndMin,
      timeZone: row.timeZone,
    });
  }
  return result;
}

export function channelSettings(
  prefs: RecipientPreferences | undefined,
  channel: NotificationChannelKind,
): ChannelSettings {
  return prefs?.channels.get(channel) ?? DEFAULT_CHANNEL;
}

/** Whether an event reaches a recipient on a channel. */
export function isDelivered(
  prefs: RecipientPreferences | undefined,
  type: EventType,
  channel: NotificationChannelKind,
): boolean {
  const definition = EVENTS[type];
  if (!channelSettings(prefs, channel).enabled) return false;
  if (prefs?.sections.get(definition.section) === false) return false;
  const own = prefs?.events.get(`${type}:${channel}`);
  if (own !== undefined) return own;
  return definition.defaultChannels.includes(channel);
}

/** Minutes after local midnight in a time zone. */
function localMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

/**
 * Minutes until the quiet hours end, or 0 outside them. A window may cross midnight
 * (22:00-07:00).
 */
export function minutesUntilQuietEnds(settings: ChannelSettings, now: Date = new Date()): number {
  const { quietStartMin: start, quietEndMin: end } = settings;
  if (start === null || end === null || start === end) return 0;
  const current = localMinutes(now, settings.timeZone);
  const inside =
    start < end ? current >= start && current < end : current >= start || current < end;
  if (!inside) return 0;
  return (end - current + 24 * 60) % (24 * 60);
}

// --- the matrix for the settings screen --------------------------------------------------------

export interface MatrixCell {
  channel: NotificationChannelKind;
  enabled: boolean;
  /** No stored choice: the catalog default applies. */
  isDefault: boolean;
}

export interface PreferenceMatrix {
  sections: {
    section: NotificationSection;
    enabled: boolean;
    events: { type: EventType; cells: MatrixCell[] }[];
  }[];
  channels: { channel: NotificationChannelKind; settings: ChannelSettings }[];
}

/** The staff member's matrix: every staff event of every section, per channel. */
export async function preferenceMatrix(userId: string): Promise<PreferenceMatrix> {
  const prefs = (await loadPreferences([userId])).get(userId);
  const sections = SECTIONS.map((section) => ({
    section,
    enabled: prefs?.sections.get(section) ?? true,
    events: EVENT_TYPES.filter(
      (type) => EVENTS[type].section === section && EVENTS[type].recipients.kind === "staff",
    ).map((type) => ({
      type,
      cells: CHANNELS.map((channel) => {
        const own = prefs?.events.get(`${type}:${channel}`);
        return {
          channel,
          enabled: own ?? EVENTS[type].defaultChannels.includes(channel),
          isDefault: own === undefined,
        };
      }),
    })),
  }));
  const channels = CHANNELS.map((channel) => ({
    channel,
    settings: channelSettings(prefs, channel),
  }));
  return { sections, channels };
}

// --- changes -----------------------------------------------------------------------------------

const channelSchema = z.enum(["IN_APP", "EMAIL", "SMS", "WHATSAPP"]);

export const preferenceChangeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("event"),
    eventType: z.string().refine(isEventType, { error: "invalidInput" }),
    channel: channelSchema,
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal("section"),
    section: z.enum(["MESSAGES", "COMMENTS", "BLOG", "USERS", "SECURITY", "SYSTEM"]),
    enabled: z.boolean(),
  }),
  z.object({
    kind: z.literal("channel"),
    channel: channelSchema,
    enabled: z.boolean().optional(),
    emailMode: z.enum(["INSTANT", "DAILY_DIGEST"]).optional(),
    quietStartMin: z.number().int().min(0).max(1439).nullable().optional(),
    quietEndMin: z.number().int().min(0).max(1439).nullable().optional(),
    timeZone: z
      .string()
      .max(64)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: zone });
          return true;
        } catch {
          return false;
        }
      })
      .optional(),
  }),
]);

/** One change from the settings screen; a choice equal to the default removes its row. */
export async function updatePreference(
  user: Pick<Profile, "id" | "role">,
  input: z.input<typeof preferenceChangeSchema>,
) {
  const change = preferenceChangeSchema.parse(input);
  await withAudit(actorOf(user), async (tx, audit) => {
    if (change.kind === "event") {
      const type = change.eventType;
      const fallback = isEventType(type) && EVENTS[type].defaultChannels.includes(change.channel);
      const key = { userId: user.id, eventType: type, channel: change.channel };
      if (change.enabled === fallback) {
        await tx.notificationPreference.deleteMany({ where: key });
      } else {
        await tx.notificationPreference.upsert({
          where: { userId_eventType_channel: key },
          create: { ...key, enabled: change.enabled },
          update: { enabled: change.enabled },
        });
      }
    } else if (change.kind === "section") {
      const key = { userId: user.id, section: change.section };
      if (change.enabled) await tx.notificationSectionSetting.deleteMany({ where: key });
      else
        await tx.notificationSectionSetting.upsert({
          where: { userId_section: key },
          create: { ...key, enabled: false },
          update: { enabled: false },
        });
    } else {
      const { kind: _kind, channel, ...settings } = change;
      const quiet =
        settings.quietStartMin === undefined && settings.quietEndMin === undefined
          ? {}
          : {
              quietStartMin: settings.quietStartMin ?? null,
              quietEndMin: settings.quietEndMin ?? null,
            };
      // Half a quiet-hours pair is refused by a CHECK constraint; both or neither.
      if ((quiet.quietStartMin === null) !== (quiet.quietEndMin === null)) {
        throw new z.ZodError([
          { code: "custom", path: ["quietEndMin"], message: "required", input: null },
        ]);
      }
      const data = {
        ...(settings.enabled !== undefined ? { enabled: settings.enabled } : {}),
        ...(settings.emailMode ? { emailMode: settings.emailMode } : {}),
        ...(settings.timeZone ? { timeZone: settings.timeZone } : {}),
        ...quiet,
      };
      await tx.notificationChannelSetting.upsert({
        where: { userId_channel: { userId: user.id, channel } },
        create: { userId: user.id, channel, ...data },
        update: data,
      });
    }
    audit({
      action: "settings.notification_preferences_updated",
      targetType: "user",
      targetId: user.id,
      metadata: change,
    });
  });
}
