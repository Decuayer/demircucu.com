import { z } from "zod";
import type { EmailConfig } from "./config";
import type { EmailFailureCode, EmailMessage, EmailResult, EmailSender } from "./types";

/**
 * Resend adapter over its REST API (`POST /emails`), without the SDK. Every outcome is a value:
 * nothing throws to the caller. Only the HTTP status and Resend's error name are logged, never
 * addresses, content or the API key.
 *
 * Retryable failures: rate limits (429), concurrent requests with the same idempotency key (409),
 * provider errors (5xx), timeouts and network errors. Everything else is final.
 */

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_TIMEOUT_MS = 10_000;

const header = z
  .string()
  .min(1)
  .max(998)
  .refine((value) => !/[\r\n]/.test(value));

const messageSchema = z.object({
  to: z.array(z.email().max(254)).min(1).max(50),
  subject: header,
  text: z.string().min(1).max(200_000),
  html: z.string().min(1).max(500_000),
  replyTo: z.email().max(254).optional(),
  idempotencyKey: z.string().min(1).max(256).optional(),
});

const sentSchema = z.object({ id: z.string().min(1).max(200) });
const errorSchema = z.object({ name: z.string().max(100) });

function failure(code: EmailFailureCode, retryable: boolean): EmailResult {
  return { status: "failed", code, retryable };
}

function failureForStatus(status: number): EmailResult {
  if (status === 429) return failure("rateLimited", true);
  if (status === 409) return failure("conflict", true);
  if (status >= 500) return failure("providerError", true);
  return failure("rejected", false);
}

export interface ResendDeps {
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export function createResendSender(config: EmailConfig, deps: ResendDeps = {}): EmailSender {
  const doFetch = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async send(input: EmailMessage): Promise<EmailResult> {
      const parsed = messageSchema.safeParse(input);
      if (!parsed.success) return failure("invalidMessage", false);
      const message = parsed.data;
      const replyTo = message.replyTo ?? config.replyTo;

      const headers: Record<string, string> = {
        authorization: `Bearer ${config.apiKey}`,
        "content-type": "application/json",
      };
      if (message.idempotencyKey) headers["idempotency-key"] = message.idempotencyKey;

      let response: Response;
      try {
        response = await doFetch(RESEND_ENDPOINT, {
          method: "POST",
          headers,
          body: JSON.stringify({
            from: config.from,
            to: message.to,
            subject: message.subject,
            text: message.text,
            html: message.html,
            ...(replyTo ? { reply_to: replyTo } : {}),
          }),
          signal: AbortSignal.timeout(timeoutMs),
          redirect: "error",
          cache: "no-store",
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        console.error("[email] resend request failed:", timedOut ? "timeout" : "network");
        return failure(timedOut ? "timeout" : "network", true);
      }

      const body: unknown = await response.json().catch(() => null);
      if (response.ok) {
        const sent = sentSchema.safeParse(body);
        if (sent.success) return { status: "sent", id: sent.data.id };
        // Accepted but unreadable: a retry could send twice, so it is final.
        console.error("[email] resend returned an unexpected body", response.status);
        return failure("invalidResponse", false);
      }

      const name = errorSchema.safeParse(body);
      console.error("[email] resend rejected the request:", response.status, name.data?.name ?? "");
      return failureForStatus(response.status);
    },
  };
}
