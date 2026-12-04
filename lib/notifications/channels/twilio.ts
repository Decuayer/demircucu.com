import "server-only";
import { z } from "zod";
import type { NotificationChannel, NotificationMessage } from "./types";

/**
 * Reference adapter for SMS and WhatsApp through Twilio's REST API, without the SDK (G6).
 * Messages carry the event summary and a link to the admin panel only: no names, addresses or
 * message texts. WhatsApp needs an approved template (Content SID) for messages outside a
 * customer-initiated session; its two variables are the summary and the link.
 */

export const E164 = /^\+[1-9]\d{7,14}$/;

export const twilioSettingsSchema = z.object({
  from: z.string().regex(E164, { error: "invalidPhone" }),
  to: z.string().regex(E164, { error: "invalidPhone" }),
  /** WhatsApp: approved template (Content SID, "HX..."). */
  contentSid: z
    .string()
    .regex(/^HX[0-9a-f]{32}$/i)
    .optional(),
  /** WhatsApp: template language, e.g. "tr" or "en_US". */
  language: z
    .string()
    .regex(/^[a-z]{2}(_[A-Z]{2})?$/)
    .optional(),
});
export type TwilioSettings = z.infer<typeof twilioSettingsSchema>;

export const twilioSecretsSchema = z.object({
  accountSid: z.string().regex(/^AC[0-9a-f]{32}$/i, { error: "invalidAccountSid" }),
  authToken: z.string().regex(/^[0-9a-f]{32}$/i, { error: "invalidAuthToken" }),
});
export type TwilioSecrets = z.infer<typeof twilioSecretsSchema>;

const responseSchema = z.object({ sid: z.string().max(64) });
const errorSchema = z.object({ code: z.number().optional() });

export function twilioChannel(
  kind: "SMS" | "WHATSAPP",
  config: { settings: TwilioSettings; secrets: TwilioSecrets } | null,
  deps: { fetch?: typeof fetch; timeoutMs?: number } = {},
): NotificationChannel {
  const doFetch = deps.fetch ?? fetch;
  return {
    id: kind,
    isConfigured: async () =>
      config !== null && (kind === "SMS" || config.settings.contentSid !== undefined),
    async send(message: NotificationMessage) {
      if (!config) return { status: "skipped", reason: "unconfigured" };
      const { settings, secrets } = config;
      const address = (number: string) => (kind === "WHATSAPP" ? `whatsapp:${number}` : number);
      const form = new URLSearchParams({ From: address(settings.from), To: address(settings.to) });
      const text = `${message.title} ${message.link}`.slice(0, 320);
      if (kind === "WHATSAPP") {
        if (!settings.contentSid) return { status: "skipped", reason: "noTemplate" };
        form.set("ContentSid", settings.contentSid);
        form.set(
          "ContentVariables",
          JSON.stringify({ "1": message.title.slice(0, 200), "2": message.link }),
        );
      } else {
        form.set("Body", text);
      }
      let response: Response;
      try {
        response = await doFetch(
          `https://api.twilio.com/2010-04-01/Accounts/${secrets.accountSid}/Messages.json`,
          {
            method: "POST",
            headers: {
              authorization: `Basic ${Buffer.from(`${secrets.accountSid}:${secrets.authToken}`).toString("base64")}`,
              "content-type": "application/x-www-form-urlencoded",
            },
            body: form.toString(),
            signal: AbortSignal.timeout(deps.timeoutMs ?? 10_000),
            redirect: "error",
            cache: "no-store",
          },
        );
      } catch (error) {
        const timeout = error instanceof Error && error.name === "TimeoutError";
        return { status: "failed", error: timeout ? "timeout" : "network", retryable: true };
      }
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        const parsed = responseSchema.safeParse(body);
        return { status: "sent", providerMessageId: parsed.success ? parsed.data.sid : null };
      }
      const code = errorSchema.safeParse(body).data?.code;
      return {
        status: "failed",
        error: `twilio:${response.status}${code ? `:${code}` : ""}`,
        retryable: response.status === 429 || response.status >= 500,
      };
    },
  };
}
