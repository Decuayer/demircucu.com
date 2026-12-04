import { z } from "zod";

/**
 * E-mail configuration from the environment (docs/email.md). Without `RESEND_API_KEY` and
 * `EMAIL_FROM` sending is switched off and every send is reported as skipped, never as a fake
 * success. A partly or wrongly set configuration is reported as invalid with the variable names
 * only; values are never logged.
 */

const address = z.email().max(254);

/** `no-reply@mail.example.com` or `Display Name <no-reply@mail.example.com>`. */
const FROM_PATTERN = /^(?:[^<>"\r\n]{1,100} <([^<>\s]+)>|([^<>\s"]+))$/;

const fromSchema = z
  .string()
  .max(360)
  .refine((value) => {
    const match = FROM_PATTERN.exec(value);
    const email = match?.[1] ?? match?.[2];
    return email !== undefined && address.safeParse(email).success;
  });

const envSchema = z.object({
  RESEND_API_KEY: z.string().regex(/^re_[A-Za-z0-9_-]{8,}$/),
  EMAIL_FROM: fromSchema,
  EMAIL_REPLY_TO: address.optional(),
});

export interface EmailConfig {
  apiKey: string;
  from: string;
  replyTo?: string;
}

export type EmailConfigState =
  | { status: "configured"; config: EmailConfig }
  | { status: "unconfigured" }
  | { status: "invalid"; variables: string[] };

const value = (raw: string | undefined) => raw?.trim() || undefined;

export function readEmailConfig(
  env: Record<string, string | undefined> = process.env,
): EmailConfigState {
  const input = {
    RESEND_API_KEY: value(env.RESEND_API_KEY),
    EMAIL_FROM: value(env.EMAIL_FROM),
    EMAIL_REPLY_TO: value(env.EMAIL_REPLY_TO),
  };
  if (!input.RESEND_API_KEY && !input.EMAIL_FROM) return { status: "unconfigured" };

  const parsed = envSchema.safeParse(input);
  if (!parsed.success) {
    const variables = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    return { status: "invalid", variables: variables.sort() };
  }
  const { RESEND_API_KEY, EMAIL_FROM, EMAIL_REPLY_TO } = parsed.data;
  return {
    status: "configured",
    config: {
      apiKey: RESEND_API_KEY,
      from: EMAIL_FROM,
      ...(EMAIL_REPLY_TO ? { replyTo: EMAIL_REPLY_TO } : {}),
    },
  };
}
