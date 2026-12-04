import "server-only";
import type { NotificationChannelConfig, NotificationChannelKind, Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { absoluteUrl } from "@/lib/env/app-url";
import {
  twilioChannel,
  twilioSecretsSchema,
  twilioSettingsSchema,
  type TwilioSecrets,
} from "./channels/twilio";
import type { NotificationChannel } from "./channels/types";
import { NotificationConfigError } from "./errors";
import { currentKey, decryptSecrets, encryptSecrets, maskSecret, SecretsKeyError } from "./secrets";

/**
 * SMS and WhatsApp configuration (G6). Saving a configuration starts a new version and turns the
 * channel off; a successful test send verifies that version; only a verified version can be
 * switched on (also enforced by a CHECK constraint). Secrets are encrypted per version and never
 * returned: views carry the masked last four characters.
 */

export const EXTERNAL_CHANNELS = ["SMS", "WHATSAPP"] as const;
export type ExternalChannel = (typeof EXTERNAL_CHANNELS)[number];
export const externalChannelSchema = z.enum(EXTERNAL_CHANNELS);

type Actor = Pick<Profile, "id" | "role">;

export interface ChannelView {
  channel: ExternalChannel;
  provider: string | null;
  status: NotificationChannelConfig["status"];
  enabled: boolean;
  verified: boolean;
  settings: Record<string, string>;
  secretHints: Record<string, string>;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  keyConfigured: boolean;
}

const stringRecord = z.record(z.string(), z.string()).catch({});

function view(channel: ExternalChannel, row: NotificationChannelConfig | null): ChannelView {
  return {
    channel,
    provider: row?.provider ?? null,
    status: row?.status ?? "UNCONFIGURED",
    enabled: row?.enabled ?? false,
    verified: row !== null && row.verifiedConfigVersion === row.configVersion,
    settings: stringRecord.parse(row?.settings ?? {}),
    secretHints: stringRecord.parse(row?.secretHints ?? {}),
    lastTestAt: row?.lastTestAt ?? null,
    lastTestOk: row?.lastTestOk ?? null,
    lastTestError: row?.lastTestError ?? null,
    keyConfigured: currentKeySafe() !== null,
  };
}

function currentKeySafe() {
  try {
    return currentKey();
  } catch {
    return null;
  }
}

export async function channelViews(): Promise<ChannelView[]> {
  const rows = await prisma.notificationChannelConfig.findMany();
  return EXTERNAL_CHANNELS.map((channel) =>
    view(channel, rows.find((row) => row.channel === channel) ?? null),
  );
}

function readSecrets(row: NotificationChannelConfig): TwilioSecrets | null {
  if (!row.secretCiphertext || !row.secretIv || !row.secretAuthTag || !row.secretKeyVersion)
    return null;
  const values = decryptSecrets(
    {
      ciphertext: Buffer.from(row.secretCiphertext),
      iv: Buffer.from(row.secretIv),
      authTag: Buffer.from(row.secretAuthTag),
      keyVersion: row.secretKeyVersion,
    },
    row.channel,
    row.configVersion,
  );
  const parsed = twilioSecretsSchema.safeParse(values);
  return parsed.success ? parsed.data : null;
}

function channelFromRow(
  channel: ExternalChannel,
  row: NotificationChannelConfig | null,
): NotificationChannel {
  if (!row || row.provider !== "twilio") return twilioChannel(channel, null);
  const settings = twilioSettingsSchema.safeParse(row.settings);
  let secrets: TwilioSecrets | null = null;
  try {
    secrets = readSecrets(row);
  } catch (error) {
    console.error(
      "[notifications] channel secrets unreadable:",
      error instanceof Error ? error.name : "unknown",
    );
  }
  return twilioChannel(
    channel,
    settings.success && secrets ? { settings: settings.data, secrets } : null,
  );
}

/** The channel used for deliveries: only an enabled, verified configuration sends. */
export async function deliveryChannel(channel: ExternalChannel): Promise<NotificationChannel> {
  const row = await prisma.notificationChannelConfig.findUnique({ where: { channel } });
  const usable = row && row.enabled && row.verifiedConfigVersion === row.configVersion;
  return channelFromRow(channel, usable ? row : null);
}

export const channelConfigSchema = z.object({
  provider: z.literal("twilio"),
  settings: twilioSettingsSchema,
  /** Omitted: keep the stored credentials. */
  secrets: twilioSecretsSchema.optional(),
});

/** Saves a configuration as a new version; the channel is off until that version passed a test. */
export async function saveChannelConfig(admin: Actor, channelInput: unknown, input: unknown) {
  const channel = externalChannelSchema.parse(channelInput);
  const data = channelConfigSchema.parse(input);
  if (!currentKeySafe()) throw new NotificationConfigError("secretsKeyMissing");
  return withAudit(actorOf(admin), async (tx, audit) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`notification-channel:${channel}`}))`;
    const existing = await tx.notificationChannelConfig.findUnique({ where: { channel } });
    const version = (existing?.configVersion ?? 0) + 1;
    let secrets: TwilioSecrets | null = data.secrets ?? null;
    if (!secrets && existing) {
      try {
        secrets = readSecrets(existing);
      } catch (error) {
        if (!(error instanceof SecretsKeyError)) throw error;
      }
    }
    if (!secrets) throw new NotificationConfigError("secretsRequired");
    const encrypted = encryptSecrets(secrets, channel, version);
    const settings = { ...data.settings };
    const row = await tx.notificationChannelConfig.upsert({
      where: { channel },
      create: {
        channel,
        provider: data.provider,
        configVersion: version,
        settings,
        secretCiphertext: new Uint8Array(encrypted.ciphertext),
        secretIv: new Uint8Array(encrypted.iv),
        secretAuthTag: new Uint8Array(encrypted.authTag),
        secretKeyVersion: encrypted.keyVersion,
        secretHints: {
          accountSid: maskSecret(secrets.accountSid),
          authToken: maskSecret(secrets.authToken),
        },
        status: "CONFIGURED",
        enabled: false,
        updatedById: admin.id,
      },
      update: {
        provider: data.provider,
        configVersion: version,
        settings,
        secretCiphertext: new Uint8Array(encrypted.ciphertext),
        secretIv: new Uint8Array(encrypted.iv),
        secretAuthTag: new Uint8Array(encrypted.authTag),
        secretKeyVersion: encrypted.keyVersion,
        secretHints: {
          accountSid: maskSecret(secrets.accountSid),
          authToken: maskSecret(secrets.authToken),
        },
        status: "CONFIGURED",
        enabled: false,
        verifiedConfigVersion: null,
        lastTestAt: null,
        lastTestOk: null,
        lastTestError: null,
        updatedById: admin.id,
      },
    });
    audit({
      action: "settings.notification_channel_updated",
      targetType: "notification_channel",
      targetId: channel,
      // Settings only; the credentials appear as "replaced" and never as values.
      changes: fieldChanges(stringRecord.parse(existing?.settings ?? {}), settings),
      metadata: { version, secretsReplaced: data.secrets !== undefined },
    });
    return view(channel, row);
  });
}

/** Sends a test message with the current version; success verifies that version. */
export async function testChannel(
  admin: Actor,
  channelInput: unknown,
  deps: { fetch?: typeof fetch } = {},
) {
  const channel = externalChannelSchema.parse(channelInput);
  const row = await prisma.notificationChannelConfig.findUnique({ where: { channel } });
  if (!row || row.status === "UNCONFIGURED") throw new NotificationConfigError("secretsRequired");
  const settings = twilioSettingsSchema.parse(row.settings);
  const secrets = readSecrets(row);
  if (!secrets) throw new NotificationConfigError("secretsRequired");
  const result = await twilioChannel(channel, { settings, secrets }, deps).send(
    {
      eventType: "test",
      severity: "INFO",
      locale: "tr",
      title: "demircucu.com test",
      summary: "demircucu.com test",
      link: absoluteUrl("/tr/admin/notifications/settings"),
      idempotencyKey: `test:${channel}:${row.configVersion}`,
    },
    { profileId: admin.id, email: null },
  );
  const ok = result.status === "sent";
  return withAudit(actorOf(admin), async (tx, audit) => {
    const updated = await tx.notificationChannelConfig.updateMany({
      // Only the version that was tested; a save in the meantime started a new one.
      where: { channel, configVersion: row.configVersion },
      data: {
        lastTestAt: new Date(),
        lastTestOk: ok,
        lastTestError:
          result.status === "failed"
            ? result.error.slice(0, 500)
            : result.status === "skipped"
              ? result.reason
              : null,
        ...(ok ? { status: "VERIFIED" as const, verifiedConfigVersion: row.configVersion } : {}),
      },
    });
    audit({
      action: "settings.notification_channel_tested",
      outcome: ok ? "SUCCESS" : "FAILURE",
      targetType: "notification_channel",
      targetId: channel,
      metadata: { version: row.configVersion, applied: updated.count === 1 },
    });
    return { ok, error: result.status === "failed" ? result.error : null };
  });
}

/** Switches a channel on (verified version only) or off. */
export async function setChannelEnabled(admin: Actor, channelInput: unknown, enabled: boolean) {
  const channel = externalChannelSchema.parse(channelInput);
  return withAudit(actorOf(admin), async (tx, audit) => {
    const row = await tx.notificationChannelConfig.findUnique({ where: { channel } });
    if (enabled && (!row || row.verifiedConfigVersion !== row.configVersion)) {
      throw new NotificationConfigError("channelNotVerified");
    }
    if (!row) return view(channel, null);
    const updated = await tx.notificationChannelConfig.update({
      where: { channel },
      data: { enabled, updatedById: admin.id },
    });
    audit({
      action: enabled
        ? "settings.notification_channel_enabled"
        : "settings.notification_channel_disabled",
      targetType: "notification_channel",
      targetId: channel,
    });
    return view(channel, updated);
  });
}

/** Removes a configuration: back to "not configured", credentials deleted. */
export async function clearChannelConfig(admin: Actor, channelInput: unknown) {
  const channel = externalChannelSchema.parse(channelInput);
  await withAudit(actorOf(admin), async (tx, audit) => {
    await tx.notificationChannelConfig.deleteMany({ where: { channel } });
    audit({
      action: "settings.notification_channel_cleared",
      targetType: "notification_channel",
      targetId: channel,
    });
  });
  return view(channel, null);
}

export type { NotificationChannelKind };
