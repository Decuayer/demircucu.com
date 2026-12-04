/**
 * Community phase 2f: the notification engine against the real database. Outbox atomicity,
 * recipients and preferences, grouping, deliveries (sent, skipped when unconfigured, retried),
 * digests, encrypted channel settings that never leave the server, the nightly job's isolated
 * steps and the key rotation script.
 */
import { auth } from "../helpers/action-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";
import { resolveTestDatabaseUrl } from "@/tests/setup/test-db";
import type { EmailMessage, EmailResult, EmailSender } from "@/lib/email";
import type { NotificationChannel } from "@/lib/notifications/channels/types";

const outbox = await import("@/lib/notifications/outbox");
const dispatch = await import("@/lib/notifications/dispatch");
const { emailChannel } = await import("@/lib/notifications/channels/email");
const notificationActions = await import("@/app/actions/notifications");
const contact = await import("@/app/actions/contact");
const interactions = await import("@/app/actions/blog_interaction");
const unreadRoute = await import("@/app/api/admin/notifications/unread/route");
const { runDailyJobs } = await import("@/lib/jobs/daily");
const { rotateNotificationKey } = await import("@/scripts/rotate-notification-key");
const signals = await import("@/lib/notifications/signals");
const adminData = await import("@/lib/data/admin");

const MOD_ID = "00000000-0000-4000-8000-000000000004";
const ADMIN2_ID = "00000000-0000-4000-8000-000000000005";
const SID = "AC" + "1".repeat(32);
const TOKEN = "f".repeat(28) + "abcd";

/** An e-mail sender that records what it sends and answers as told. */
function sender(answer: EmailResult = { status: "sent", id: "em_1" }) {
  const sent: EmailMessage[] = [];
  const send = vi.fn(async (message: EmailMessage) => {
    sent.push(message);
    return answer;
  });
  const value: EmailSender = { send };
  return { sent, send, value };
}

/** The e-mail channel with a configured sender, for tests. */
function deps(mail = sender()) {
  const email: NotificationChannel = {
    ...emailChannel(mail.value),
    isConfigured: async () => true,
  };
  return { mail, deps: { channels: { EMAIL: email } } };
}

const as = async (id: string | null) => {
  auth.current = id ? await prisma.profile.findUniqueOrThrow({ where: { id } }) : null;
};

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  await prisma.profile.create({
    data: { id: MOD_ID, email: "mod@example.test", name: "Mod", role: "MODERATOR" },
  });
  vi.stubEnv("NOTIFICATION_SECRETS_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("NOTIFICATION_SECRETS_KEY_VERSION", "1");
  await as(SEED_ADMIN_ID);
});
afterEach(() => vi.unstubAllEnvs());

describe("outbox", () => {
  it("writes the event in the mutation's transaction: a rollback leaves none", async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await outbox.emitEvent(tx, "contact_message.received", { messageId: "m1" });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await prisma.notificationEvent.count()).toBe(0);
  });

  it("refuses payloads outside the event's schema", async () => {
    await expect(
      outbox.emitStandalone("user.role_changed", { userId: "u", role: "OWNER" as never }),
    ).rejects.toThrow();
  });

  it("is written by real actions, and not when they fail", async () => {
    expect(
      await contact.submitContactMessage({
        name: "Ayşe",
        email: "a@example.test",
        message: "Merhaba, bir sorum var.",
      }),
    ).toEqual({
      success: true,
    });
    const [event] = await prisma.notificationEvent.findMany();
    expect(event).toMatchObject({ type: "contact_message.received", severity: "INFO" });
    expect(JSON.stringify(event?.payload)).not.toContain("a@example.test");

    await as(SEED_USER_ID);
    expect(
      await interactions.addComment({ postId: "missing-post-id", content: "Merhaba" }),
    ).toEqual({ error: "notFound" });
    expect(await prisma.notificationEvent.count({ where: { type: "comment.created" } })).toBe(0);
  });
});

describe("dispatch", () => {
  it("reaches the staff with the section's permission, in-app and by e-mail, with the contact details", async () => {
    await contact.submitContactMessage({
      name: "Ayşe",
      email: "ayse@example.test",
      subject: "Teklif",
      message: "İş birliği teklifi",
    });
    const event = await prisma.notificationEvent.findFirstOrThrow();
    const { mail, deps: d } = deps();
    expect(await dispatch.dispatchEvent(event.id, d)).toBe(true);

    // MESSAGES needs messages.manage: the admin, not the moderator.
    const inApp = await prisma.notification.findMany();
    expect(inApp.map((n) => n.recipientId)).toEqual([SEED_ADMIN_ID]);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({
      to: ["admin@example.test"],
      replyTo: "ayse@example.test",
    });
    expect(mail.sent[0]?.text).toContain("İş birliği teklifi");
    const [delivery] = await prisma.notificationDelivery.findMany();
    expect(delivery).toMatchObject({
      channel: "EMAIL",
      status: "SENT",
      attempts: 1,
      providerMessageId: "em_1",
    });

    // Dispatched once: a second run does nothing.
    expect(await dispatch.dispatchEvent(event.id, d)).toBe(false);
    expect(await prisma.notificationDelivery.count()).toBe(1);
  });

  it("groups repeated events into one in-app notification with a count", async () => {
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    await as(SEED_USER_ID);
    for (const text of ["Bir", "İki", "Üç"])
      await interactions.addComment({ postId: post.id, content: `Yorum ${text}` });
    for (const event of await prisma.notificationEvent.findMany())
      await dispatch.dispatchEvent(event.id, deps().deps);
    // COMMENTS: admin and moderator, in-app only by default.
    const rows = await prisma.notification.findMany({ orderBy: { recipientId: "asc" } });
    expect(rows.map((row) => [row.recipientId, row.count])).toEqual([
      [SEED_ADMIN_ID, 3],
      [MOD_ID, 3],
    ]);
    expect(await prisma.notificationDelivery.count()).toBe(0);
  });

  it("follows preferences: event choice, section switch and channel switch", async () => {
    await as(SEED_ADMIN_ID);
    await notificationActions.updateNotificationPreference({
      kind: "event",
      eventType: "contact_message.received",
      channel: "EMAIL",
      enabled: false,
    });
    const first = await outbox.emitStandalone("contact_message.received", { messageId: "m1" });
    await dispatch.dispatchEvent(first, deps().deps);
    expect(await prisma.notificationDelivery.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(1);

    await notificationActions.updateNotificationPreference({
      kind: "section",
      section: "MESSAGES",
      enabled: false,
    });
    const second = await outbox.emitStandalone("contact_message.received", { messageId: "m2" });
    await dispatch.dispatchEvent(second, deps().deps);
    expect(await prisma.notification.count()).toBe(1);

    // Back to the defaults: the rows are removed.
    await notificationActions.updateNotificationPreference({
      kind: "section",
      section: "MESSAGES",
      enabled: true,
    });
    await notificationActions.updateNotificationPreference({
      kind: "event",
      eventType: "contact_message.received",
      channel: "EMAIL",
      enabled: true,
    });
    expect(await prisma.notificationPreference.count()).toBe(0);
    expect(await prisma.notificationSectionSetting.count()).toBe(0);
  });

  it("records unconfigured channels as skipped, without an error", async () => {
    const id = await outbox.emitStandalone("security.admin_login_failed_burst", {
      userId: SEED_ADMIN_ID,
      failures: 6,
    });
    // The real e-mail channel: no RESEND_API_KEY in tests.
    await dispatch.dispatchEvent(id);
    const deliveries = await prisma.notificationDelivery.findMany({ orderBy: { channel: "asc" } });
    expect(deliveries.map((d) => [d.channel, d.status, d.skipReason])).toEqual([
      ["EMAIL", "SKIPPED", "unconfigured"],
      ["SMS", "SKIPPED", "unconfigured"],
      ["WHATSAPP", "SKIPPED", "unconfigured"],
    ]);
    expect(
      (await prisma.notificationEvent.findUniqueOrThrow({ where: { id } })).lastError,
    ).toBeNull();
  });

  it("collects digest e-mails and sends them as one", async () => {
    await notificationActions.updateNotificationPreference({
      kind: "channel",
      channel: "EMAIL",
      emailMode: "DAILY_DIGEST",
    });
    const { mail, deps: d } = deps();
    for (const n of [1, 2]) {
      await dispatch.dispatchEvent(
        await outbox.emitStandalone("user.banned", { userId: `u${n}`, permanent: true }),
        d,
      );
    }
    expect(mail.sent).toHaveLength(0);
    expect(
      await prisma.notificationDelivery.count({
        where: { status: "PENDING", digestKey: { not: null } },
      }),
    ).toBe(2);
    expect(await dispatch.sendDigests(Date.now() + 10_000, { sender: mail.value, ...d })).toBe(1);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.subject).toBe("Günlük özet: 2 bildirim");
    expect(await prisma.notificationDelivery.count({ where: { status: "SENT" } })).toBe(2);

    // CRITICAL events never wait for the digest.
    await dispatch.dispatchEvent(
      await outbox.emitStandalone("system.job_failed", { job: "daily", step: "x" }),
      d,
    );
    expect(mail.sent).toHaveLength(2);
  });

  it("retries failed deliveries with backoff, up to the limit, and by hand", async () => {
    const failing = sender({ status: "failed", code: "providerError", retryable: true });
    const id = await outbox.emitStandalone("user.banned", { userId: "u1", permanent: false });
    await dispatch.dispatchEvent(id, deps(failing).deps);
    let delivery = await prisma.notificationDelivery.findFirstOrThrow();
    expect(delivery).toMatchObject({ status: "FAILED", attempts: 1, lastError: "providerError" });
    expect(delivery.nextAttemptAt?.getTime()).toBeGreaterThan(Date.now());

    // Each night is a day later; the backoff is always due by then.
    for (let night = 1; night <= 6; night++) {
      const now = () => new Date(Date.now() + night * 24 * 3_600_000);
      await dispatch.retryDue(Date.now() + 10_000, { ...deps(failing).deps, now });
    }
    delivery = await prisma.notificationDelivery.findFirstOrThrow();
    expect(delivery.attempts).toBe(dispatch.MAX_ATTEMPTS);
    expect(delivery.nextAttemptAt).toBeNull();

    // The admin's retry button.
    expect(await notificationActions.retryNotificationDelivery(delivery.id)).toMatchObject({
      success: true,
    });
    expect(
      await prisma.auditLog.count({ where: { action: "notification.delivery_retried" } }),
    ).toBe(1);
    await as(MOD_ID);
    expect(await notificationActions.retryNotificationDelivery(delivery.id)).toEqual({
      error: "forbidden",
    });
  });

  it("sends review decisions to the author by e-mail only, unless the author turned them off", async () => {
    const post = await prisma.blogPost.create({
      data: {
        slug: "c-1",
        kind: "COMMUNITY",
        language: "TR",
        authorId: SEED_USER_ID,
        titleTr: "Yazım",
        excerptTr: "e",
        contentTr: "c",
      },
    });
    const { mail, deps: d } = deps();
    const decide = async () =>
      dispatch.dispatchEvent(
        await outbox.emitStandalone("blog.author_status_changed", {
          postId: post.id,
          title: "Yazım",
          decision: "approved",
          revision: false,
        }),
        d,
      );
    await decide();
    expect(mail.sent.map((m) => m.to)).toEqual([["user@example.test"]]);
    expect(mail.sent[0]?.text).toContain("Yazınız onaylandı");
    expect(await prisma.notification.count()).toBe(0);

    await as(SEED_USER_ID);
    expect(await notificationActions.setBlogStatusEmails(false)).toEqual({ success: true });
    await decide();
    expect(mail.sent).toHaveLength(1);
  });
});

describe("inbox", () => {
  it("lists, counts and marks only the viewer's own notifications", async () => {
    for (const n of [1, 2])
      await dispatch.dispatchEvent(
        await outbox.emitStandalone("user.role_changed", { userId: `u${n}`, role: "MODERATOR" }),
        deps().deps,
      );
    await prisma.profile.create({
      data: { id: ADMIN2_ID, email: "a2@example.test", role: "ADMIN" },
    });

    const list = await notificationActions.listMyNotifications({ unread: true }, "en");
    expect(list).toMatchObject({ success: true });
    const items = "items" in list ? (list.items ?? []) : [];
    expect(items).toHaveLength(2);
    expect(items[0]?.title).toBe("Role changed: MODERATOR");
    expect(await (await unreadRoute.GET()).json()).toEqual({ unread: 2 });

    await as(ADMIN2_ID);
    expect(
      await notificationActions.markNotificationsRead({ ids: items.map((item) => item.id) }),
    ).toEqual({ success: true, count: 0 });
    await as(SEED_ADMIN_ID);
    expect(await notificationActions.markAllNotificationsRead()).toEqual({
      success: true,
      count: 2,
    });
    expect(await (await unreadRoute.GET()).json()).toEqual({ unread: 0 });
    await as(SEED_USER_ID);
    expect((await unreadRoute.GET()).status).toBe(403);
  });
});

describe("SMS and WhatsApp settings", () => {
  const settings = { from: "+15005550006", to: "+905551112233" };

  it("never returns or records the credentials, and enables only a verified version", async () => {
    const saved = await notificationActions.saveNotificationChannel("SMS", {
      provider: "twilio",
      settings,
      secrets: { accountSid: SID, authToken: TOKEN },
    });
    expect(JSON.stringify(saved)).not.toContain(TOKEN);
    expect(JSON.stringify(saved)).not.toContain(SID);
    expect(saved).toMatchObject({
      success: true,
      channel: {
        status: "CONFIGURED",
        enabled: false,
        verified: false,
        secretHints: { authToken: "••••abcd" },
      },
    });

    const row = await prisma.notificationChannelConfig.findUniqueOrThrow({
      where: { channel: "SMS" },
    });
    expect(Buffer.from(row.secretCiphertext ?? []).toString("utf8")).not.toContain(TOKEN);
    const records = await prisma.auditLog.findMany({
      where: { targetType: "notification_channel" },
    });
    expect(JSON.stringify(records)).not.toContain(TOKEN);

    expect(await notificationActions.setNotificationChannelEnabled("SMS", true)).toEqual({
      error: "channelNotVerified",
    });

    const channels = await import("@/lib/notifications/config");
    const admin = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_ADMIN_ID } });
    const twilio = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }),
    );
    expect(await channels.testChannel(admin, "SMS", { fetch: twilio })).toEqual({
      ok: true,
      error: null,
    });
    expect(await notificationActions.setNotificationChannelEnabled("SMS", true)).toEqual({
      success: true,
    });

    // A new configuration version turns the channel off again until it is tested.
    await notificationActions.saveNotificationChannel("SMS", {
      provider: "twilio",
      settings: { ...settings, to: "+905559998877" },
    });
    const after = await prisma.notificationChannelConfig.findUniqueOrThrow({
      where: { channel: "SMS" },
    });
    expect(after).toMatchObject({
      enabled: false,
      status: "CONFIGURED",
      configVersion: 2,
      verifiedConfigVersion: null,
    });
  });

  it("requires credentials, the encryption key and the right role", async () => {
    expect(
      await notificationActions.saveNotificationChannel("SMS", { provider: "twilio", settings }),
    ).toEqual({ error: "secretsRequired" });
    vi.stubEnv("NOTIFICATION_SECRETS_KEY", "");
    expect(
      await notificationActions.saveNotificationChannel("SMS", {
        provider: "twilio",
        settings,
        secrets: { accountSid: SID, authToken: TOKEN },
      }),
    ).toEqual({
      error: "secretsKeyMissing",
    });
    await as(MOD_ID);
    expect(await notificationActions.saveNotificationChannel("SMS", {})).toEqual({
      error: "forbidden",
    });
    expect(await notificationActions.saveNotificationChannel("EMAIL", {})).toEqual({
      error: "forbidden",
    });
  });

  it("rotates the key without changing the verified version", async () => {
    const oldKey = process.env.NOTIFICATION_SECRETS_KEY;
    await notificationActions.saveNotificationChannel("WHATSAPP", {
      provider: "twilio",
      settings,
      secrets: { accountSid: SID, authToken: TOKEN },
    });
    const env = {
      NOTIFICATION_SECRETS_KEY: randomBytes(32).toString("base64"),
      NOTIFICATION_SECRETS_KEY_VERSION: "2",
      NOTIFICATION_SECRETS_KEY_PREVIOUS: oldKey,
      NOTIFICATION_SECRETS_KEY_PREVIOUS_VERSION: "1",
    };
    const db = new Client({ connectionString: resolveTestDatabaseUrl() });
    await db.connect();
    try {
      expect(await rotateNotificationKey(db, { apply: false, env })).toEqual({
        rotated: 1,
        current: 0,
      });
      expect(
        (
          await prisma.notificationChannelConfig.findUniqueOrThrow({
            where: { channel: "WHATSAPP" },
          })
        ).secretKeyVersion,
      ).toBe(1);
      expect(await rotateNotificationKey(db, { apply: true, env })).toEqual({
        rotated: 1,
        current: 0,
      });
      expect(await rotateNotificationKey(db, { apply: true, env })).toEqual({
        rotated: 0,
        current: 1,
      });
    } finally {
      await db.end();
    }
    expect(
      (await prisma.notificationChannelConfig.findUniqueOrThrow({ where: { channel: "WHATSAPP" } }))
        .secretKeyVersion,
    ).toBe(2);
  });
});

describe("nightly job", () => {
  it("keeps going when a step fails, and reports the failure", async () => {
    const ran: string[] = [];
    const results = await runDailyJobs(new Date(), [
      { name: "first", budgetMs: 1000, run: async () => (ran.push("first"), {}) },
      {
        name: "broken",
        budgetMs: 1000,
        run: async () => {
          throw new TypeError("boom");
        },
      },
      { name: "last", budgetMs: 1000, run: async () => (ran.push("last"), { n: 1 }) },
    ]);
    expect(ran).toEqual(["first", "last"]);
    expect(results.map((r) => [r.step, r.ok])).toEqual([
      ["first", true],
      ["broken", false],
      ["last", true],
    ]);
    expect(
      await prisma.notificationEvent.findFirstOrThrow({ where: { type: "system.job_failed" } }),
    ).toMatchObject({
      payload: { job: "daily", step: "broken" },
    });
    expect(
      await prisma.auditLog.findFirstOrThrow({ where: { action: "system.job_failed" } }),
    ).toMatchObject({
      actorType: "CRON",
      outcome: "FAILURE",
      targetId: "broken",
    });
  });

  it("purges audit records past the retention period and records the purge", async () => {
    await prisma.$executeRaw`INSERT INTO "AuditLog" (id, "occurredAt", "actorType", action, outcome)
      VALUES ('old-record', now() - interval '400 days', 'SYSTEM', 'test.old', 'SUCCESS')`;
    const results = await runDailyJobs(new Date());
    expect(results.find((r) => r.step === "auditRetention")).toMatchObject({
      ok: true,
      detail: { removed: 1 },
    });
    expect(await prisma.auditLog.findUnique({ where: { id: "old-record" } })).toBeNull();
    expect(
      await prisma.auditLog.count({
        where: { action: "system.job_completed", targetId: "auditRetention" },
      }),
    ).toBe(1);
  });
});

describe("signals, admin reads and remaining paths", () => {
  it("emits pattern signals once per window", async () => {
    await signals.signalRegistered(SEED_USER_ID, "google");
    await signals.signalRegistered(SEED_USER_ID, "google");
    expect(await prisma.notificationEvent.count({ where: { type: "user.registered" } })).toBe(1);

    for (let i = 0; i < 8; i++) await signals.signalAdminLoginFailure("admin@example.test");
    await signals.signalAdminLoginFailure("user@example.test");
    await signals.signalAdminLoginFailure("nobody@example.test");
    const bursts = await prisma.notificationEvent.findMany({
      where: { type: "security.admin_login_failed_burst" },
    });
    expect(bursts).toHaveLength(1);
    expect(bursts[0]).toMatchObject({ severity: "CRITICAL", targetId: SEED_ADMIN_ID });

    await signals.signalQuotaExceeded(SEED_USER_ID, "dailyImageLimit");
    await signals.signalQuotaExceeded(SEED_USER_ID, "storageQuotaExceeded");
    expect(
      await prisma.notificationEvent.count({ where: { type: "quota.exceeded_repeatedly" } }),
    ).toBe(1);

    await signals.signalSyncFailed("run-1", "PARTIAL");
    expect(
      await prisma.notificationEvent.findFirst({ where: { type: "github_sync.failed" } }),
    ).toMatchObject({ targetId: "run-1" });
  });

  it("sends SMS through a configured, verified and enabled channel", async () => {
    await notificationActions.saveNotificationChannel("SMS", {
      provider: "twilio",
      settings: { from: "+15005550006", to: "+905551112233" },
      secrets: { accountSid: SID, authToken: TOKEN },
    });
    const channels = await import("@/lib/notifications/config");
    const admin = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_ADMIN_ID } });
    const twilio = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify({ sid: "SM9" }), { status: 201 }),
    );
    await channels.testChannel(admin, "SMS", { fetch: twilio });
    await notificationActions.setNotificationChannelEnabled("SMS", true);

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ sid: "SM10" }), { status: 201 }));
    const id = await outbox.emitStandalone("system.job_failed", { job: "daily", step: "digest" });
    await notificationActions.updateNotificationPreference({
      kind: "event",
      eventType: "system.job_failed",
      channel: "SMS",
      enabled: true,
    });
    await dispatch.dispatchEvent(id, deps().deps);
    const sms = await prisma.notificationDelivery.findFirstOrThrow({ where: { channel: "SMS" } });
    expect(sms).toMatchObject({ status: "SENT", providerMessageId: "SM10" });
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("api.twilio.com");
    fetchSpy.mockRestore();

    const views = await adminData.adminNotificationChannels();
    expect(views.find((v) => v.channel === "SMS")).toMatchObject({
      enabled: true,
      verified: true,
      keyConfigured: true,
    });
    expect(views.find((v) => v.channel === "WHATSAPP")).toMatchObject({
      status: "UNCONFIGURED",
      enabled: false,
    });

    expect(await notificationActions.clearNotificationChannel("SMS")).toEqual({ success: true });
    expect(await prisma.notificationChannelConfig.count()).toBe(0);
    expect(await notificationActions.testNotificationChannel("SMS")).toEqual({
      error: "secretsRequired",
    });
  });

  it("returns the preference matrix and refuses invalid channel settings", async () => {
    await notificationActions.updateNotificationPreference({
      kind: "event",
      eventType: "user.banned",
      channel: "EMAIL",
      enabled: false,
    });
    const matrix = await adminData.adminNotificationPreferences();
    const users = matrix.sections.find((s) => s.section === "USERS");
    const banned = users?.events.find((e) => e.type === "user.banned");
    expect(banned?.cells.find((c) => c.channel === "EMAIL")).toEqual({
      channel: "EMAIL",
      enabled: false,
      isDefault: false,
    });
    expect(banned?.cells.find((c) => c.channel === "IN_APP")).toEqual({
      channel: "IN_APP",
      enabled: true,
      isDefault: true,
    });
    // Author events are not part of the staff matrix.
    expect(matrix.sections.flatMap((s) => s.events.map((e) => e.type))).not.toContain(
      "blog.author_status_changed",
    );

    expect(
      await notificationActions.updateNotificationPreference({
        kind: "channel",
        channel: "SMS",
        timeZone: "Mars/Olympus",
      }),
    ).toMatchObject({
      error: "invalidInput",
    });
    expect(
      await notificationActions.updateNotificationPreference({
        kind: "channel",
        channel: "SMS",
        quietStartMin: 1320,
      }),
    ).toMatchObject({
      error: "invalidInput",
    });
    expect(
      await notificationActions.updateNotificationPreference({
        kind: "channel",
        channel: "SMS",
        quietStartMin: 1320,
        quietEndMin: 420,
        timeZone: "Europe/Berlin",
      }),
    ).toEqual({ success: true });
    expect(
      await notificationActions.updateNotificationPreference({
        kind: "event",
        eventType: "no.such",
        channel: "SMS",
        enabled: true,
      }),
    ).toMatchObject({
      error: "invalidInput",
    });
    await as(null);
    expect(
      await notificationActions.updateNotificationPreference({
        kind: "section",
        section: "USERS",
        enabled: false,
      }),
    ).toEqual({
      error: "unauthenticated",
    });
    expect(await notificationActions.listMyNotifications({}, "tr")).toEqual({
      error: "unauthenticated",
    });
    expect(await notificationActions.markNotificationsRead({ ids: ["x"] })).toEqual({
      error: "unauthenticated",
    });
    expect(await notificationActions.markAllNotificationsRead()).toEqual({
      error: "unauthenticated",
    });
    expect(await notificationActions.setBlogStatusEmails(true)).toEqual({
      error: "unauthenticated",
    });
  });

  it("handles unknown event types, pending events and the delivery log", async () => {
    const legacy = await prisma.notificationEvent.create({
      data: { type: "legacy.event", severity: "INFO", payload: {} },
    });
    expect(await dispatch.dispatchEvent(legacy.id)).toBe(true);
    expect(
      (await prisma.notificationEvent.findUniqueOrThrow({ where: { id: legacy.id } })).lastError,
    ).toBe("unknownEventType");

    for (const n of [1, 2])
      await outbox.emitStandalone("user.banned", { userId: `u${n}`, permanent: false });
    expect(await dispatch.dispatchPending(Date.now() + 10_000, deps().deps)).toBe(2);
    expect(await dispatch.dispatchPending(Date.now() + 10_000, deps().deps)).toBe(0);

    const log = await adminData.adminListDeliveries({ channel: "EMAIL", status: "SENT" });
    expect(log.total).toBe(2);
    expect(log.rows[0]).toMatchObject({
      channel: "EMAIL",
      status: "SENT",
      event: { type: "user.banned" },
    });
    expect(JSON.stringify(log.rows)).not.toContain("example.test");

    // A digest without a configured e-mail channel is recorded as skipped.
    await notificationActions.updateNotificationPreference({
      kind: "channel",
      channel: "EMAIL",
      emailMode: "DAILY_DIGEST",
    });
    await dispatch.dispatchEvent(
      await outbox.emitStandalone("user.banned", { userId: "u3", permanent: false }),
      deps().deps,
    );
    expect(await dispatch.sendDigests(Date.now() + 10_000)).toBe(0);
    expect(
      await prisma.notificationDelivery.count({
        where: { status: "SKIPPED", digestKey: { not: null } },
      }),
    ).toBe(1);
  });
});

describe("edge cases", () => {
  it("holds SMS during quiet hours, but not critical events", async () => {
    const sms: NotificationChannel = {
      id: "SMS",
      isConfigured: async () => true,
      send: vi.fn<NotificationChannel["send"]>(async () => ({
        status: "sent",
        providerMessageId: null,
      })),
    };
    await notificationActions.updateNotificationPreference({
      kind: "event",
      eventType: "user.banned",
      channel: "SMS",
      enabled: true,
    });
    await notificationActions.updateNotificationPreference({
      kind: "channel",
      channel: "SMS",
      quietStartMin: 0,
      quietEndMin: 1439,
      timeZone: "UTC",
    });
    const noon = () => new Date("2026-12-05T12:00:00Z");
    await dispatch.dispatchEvent(
      await outbox.emitStandalone("user.banned", { userId: "u1", permanent: true }),
      {
        channels: { ...deps().deps.channels, SMS: sms },
        now: noon,
      },
    );
    const held = await prisma.notificationDelivery.findFirstOrThrow({ where: { channel: "SMS" } });
    expect(held).toMatchObject({ status: "PENDING", attempts: 0 });
    expect(held.nextAttemptAt?.getTime()).toBeGreaterThan(noon().getTime());
    expect(sms.send).not.toHaveBeenCalled();

    await dispatch.dispatchEvent(
      await outbox.emitStandalone("security.admin_login_failed_burst", {
        userId: "u1",
        failures: 6,
      }),
      {
        channels: { ...deps().deps.channels, SMS: sms },
        now: noon,
      },
    );
    expect(sms.send).toHaveBeenCalledTimes(1);
  });

  it("records a channel that throws as a retryable failure, and skips placeholder addresses", async () => {
    const broken: NotificationChannel = {
      id: "EMAIL",
      isConfigured: async () => true,
      send: async () => {
        throw new TypeError("boom");
      },
    };
    await dispatch.dispatchEvent(
      await outbox.emitStandalone("user.banned", { userId: "u1", permanent: true }),
      { channels: { EMAIL: broken } },
    );
    expect(await prisma.notificationDelivery.findFirstOrThrow()).toMatchObject({
      status: "FAILED",
      lastError: "TypeError",
    });

    await prisma.notificationDelivery.deleteMany();
    await prisma.profile.update({
      where: { id: SEED_ADMIN_ID },
      data: { email: "x@users.invalid" },
    });
    const { mail, deps: d } = deps();
    await dispatch.dispatchEvent(
      await outbox.emitStandalone("user.banned", { userId: "u2", permanent: true }),
      d,
    );
    expect(mail.sent).toHaveLength(0);
    expect(await prisma.notificationDelivery.findFirstOrThrow()).toMatchObject({
      status: "SKIPPED",
    });
  });

  it("pages the inbox and refuses to retry deliveries that did not fail", async () => {
    for (let n = 1; n <= 3; n++) {
      await dispatch.dispatchEvent(
        await outbox.emitStandalone("user.role_changed", { userId: `u${n}`, role: "USER" }),
        deps().deps,
      );
    }
    const first = await notificationActions.listMyNotifications({ take: 2 }, "tr");
    const page1 = "items" in first ? first : null;
    expect(page1?.items).toHaveLength(2);
    expect(page1?.nextCursor).toBeTruthy();
    const second = await notificationActions.listMyNotifications(
      { take: 2, cursor: page1?.nextCursor },
      "tr",
    );
    expect("items" in second ? second.items : []).toHaveLength(1);

    const sent = await prisma.notificationDelivery.findFirstOrThrow({ where: { status: "SENT" } });
    expect(await notificationActions.retryNotificationDelivery(sent.id)).toEqual({
      error: "notFound",
    });
    expect(await adminData.adminListDeliveries({})).toMatchObject({ total: 3 });
  });
});

describe("e-mail channel and delivery log filters", () => {
  it("maps an unconfigured sender to skipped and filters the log by channel and status", async () => {
    const channel = emailChannel(sender({ status: "skipped", reason: "unconfigured" }).value);
    const result = await channel.send(
      {
        eventType: "user.banned",
        severity: "WARNING",
        locale: "tr",
        title: "t",
        summary: "s",
        link: "https://demircucu.com/tr/admin",
        idempotencyKey: "k",
      },
      { profileId: SEED_ADMIN_ID, email: "admin@example.test" },
    );
    expect(result).toEqual({ status: "skipped", reason: "unconfigured" });

    await dispatch.dispatchEvent(
      await outbox.emitStandalone("user.banned", { userId: "u1", permanent: true }),
      deps().deps,
    );
    expect(await adminData.adminListDeliveries({ channel: "SMS" })).toMatchObject({ total: 0 });
    expect(await adminData.adminListDeliveries({ status: "FAILED" })).toMatchObject({ total: 0 });
    expect(await adminData.adminListDeliveries({ status: "SENT" })).toMatchObject({ total: 1 });
  });
});
