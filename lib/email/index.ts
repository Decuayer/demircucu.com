import "server-only";
import { readEmailConfig } from "./config";
import { createResendSender } from "./resend";
import type { EmailSender } from "./types";

export type { EmailMessage, EmailResult, EmailSender } from "./types";

const unconfigured: EmailSender = {
  send: async () => ({ status: "skipped", reason: "unconfigured" }),
};

/** The e-mail sender for this environment; skips every send when e-mail is not configured. */
export function getEmailSender(env: Record<string, string | undefined> = process.env): EmailSender {
  const state = readEmailConfig(env);
  if (state.status === "configured") return createResendSender(state.config);
  if (state.status === "invalid") {
    console.error("[email] invalid configuration, sending is off:", state.variables.join(", "));
  }
  return unconfigured;
}
