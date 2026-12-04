/**
 * Provider-independent e-mail sending contract. The Resend adapter (lib/email/resend.ts) is the
 * only implementation today; callers depend on this interface so the notification engine can
 * wrap it as a channel and tests can replace it.
 */
export interface EmailMessage {
  to: readonly string[];
  subject: string;
  text: string;
  html: string;
  /** Overrides the configured `EMAIL_REPLY_TO`. */
  replyTo?: string;
  /** Same key within 24 hours: the provider sends the e-mail once. */
  idempotencyKey?: string;
}

export type EmailFailureCode =
  | "invalidMessage"
  | "rejected"
  | "rateLimited"
  | "conflict"
  | "providerError"
  | "invalidResponse"
  | "timeout"
  | "network";

export type EmailResult =
  | { status: "sent"; id: string }
  | { status: "skipped"; reason: "unconfigured" }
  | { status: "failed"; code: EmailFailureCode; retryable: boolean };

export interface EmailSender {
  send(message: EmailMessage): Promise<EmailResult>;
}
