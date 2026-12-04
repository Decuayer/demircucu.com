// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { twilioChannel, twilioSecretsSchema, twilioSettingsSchema } from "./channels/twilio";
import type { NotificationMessage } from "./channels/types";

const secrets = { accountSid: "AC" + "1".repeat(32), authToken: "f".repeat(32) };
const message: NotificationMessage = {
  eventType: "security.admin_login_failed_burst",
  severity: "CRITICAL",
  locale: "tr",
  title: "Yönetici hesabında başarısız girişler",
  summary: "summary",
  link: "https://demircucu.com/tr/admin/audit",
  details: ["Ayşe <ayse@example.org>", "gizli mesaj"],
  idempotencyKey: "e1",
};
const recipient = { profileId: "p1", email: "admin@example.test" };

function fakeFetch(status = 201, body: unknown = { sid: "SM123" }) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}

describe("Twilio adapter", () => {
  it("sends an SMS with the summary and link only, never details or addresses", async () => {
    const fetchFn = fakeFetch();
    const channel = twilioChannel(
      "SMS",
      { settings: { from: "+15005550006", to: "+905551112233" }, secrets },
      { fetch: fetchFn },
    );
    expect(await channel.isConfigured()).toBe(true);
    expect(await channel.send(message, recipient)).toEqual({
      status: "sent",
      providerMessageId: "SM123",
    });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(
      `https://api.twilio.com/2010-04-01/Accounts/${secrets.accountSid}/Messages.json`,
    );
    expect(init?.headers).toMatchObject({
      authorization: `Basic ${Buffer.from(`${secrets.accountSid}:${secrets.authToken}`).toString("base64")}`,
    });
    const form = new URLSearchParams(String(init?.body));
    expect(form.get("To")).toBe("+905551112233");
    expect(form.get("Body")).toBe(`${message.title} ${message.link}`);
    expect(String(init?.body)).not.toContain("ayse");
    expect(String(init?.body)).not.toContain("gizli");
  });

  it("sends WhatsApp through an approved template only", async () => {
    const fetchFn = fakeFetch();
    const settings = {
      from: "+15005550006",
      to: "+905551112233",
      contentSid: "HX" + "a".repeat(32),
    };
    const channel = twilioChannel("WHATSAPP", { settings, secrets }, { fetch: fetchFn });
    await channel.send(message, recipient);
    const form = new URLSearchParams(String(fetchFn.mock.calls[0]![1]?.body));
    expect(form.get("From")).toBe("whatsapp:+15005550006");
    expect(form.get("ContentSid")).toBe(settings.contentSid);
    expect(JSON.parse(form.get("ContentVariables") ?? "{}")).toEqual({
      "1": message.title,
      "2": message.link,
    });

    const noTemplate = twilioChannel(
      "WHATSAPP",
      { settings: { from: "+15005550006", to: "+905551112233" }, secrets },
      { fetch: fetchFn },
    );
    expect(await noTemplate.isConfigured()).toBe(false);
    expect(await noTemplate.send(message, recipient)).toEqual({
      status: "skipped",
      reason: "noTemplate",
    });
  });

  it("is skipped without configuration and maps failures", async () => {
    expect(await twilioChannel("SMS", null).isConfigured()).toBe(false);
    expect(await twilioChannel("SMS", null).send(message, recipient)).toEqual({
      status: "skipped",
      reason: "unconfigured",
    });
    const config = { settings: { from: "+15005550006", to: "+905551112233" }, secrets };
    const at = (status: number) =>
      twilioChannel("SMS", config, { fetch: fakeFetch(status, { code: 21211 }) }).send(
        message,
        recipient,
      );
    expect(await at(400)).toEqual({
      status: "failed",
      error: "twilio:400:21211",
      retryable: false,
    });
    expect(await at(429)).toMatchObject({ retryable: true });
    expect(await at(503)).toMatchObject({ retryable: true });
    const broken = twilioChannel("SMS", config, {
      fetch: vi.fn<typeof fetch>(async () => {
        throw new TypeError("x");
      }),
    });
    expect(await broken.send(message, recipient)).toEqual({
      status: "failed",
      error: "network",
      retryable: true,
    });
  });

  it("validates numbers in E.164 and credentials", () => {
    expect(
      twilioSettingsSchema.safeParse({ from: "05551112233", to: "+905551112233" }).success,
    ).toBe(false);
    expect(twilioSettingsSchema.safeParse({ from: "+905551112233", to: "+90 555" }).success).toBe(
      false,
    );
    expect(twilioSecretsSchema.safeParse({ accountSid: "AC123", authToken: "x" }).success).toBe(
      false,
    );
  });
});
