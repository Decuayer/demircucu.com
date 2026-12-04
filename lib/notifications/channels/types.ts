import type { NotificationChannelKind, NotificationSeverity } from "@prisma/client";

/** What a channel delivers: texts are already translated, the link is absolute. */
export interface NotificationMessage {
  eventType: string;
  severity: NotificationSeverity;
  locale: "tr" | "en";
  title: string;
  summary: string;
  link: string;
  /** E-mail only: extra lines (e.g. a contact message) and the address replies go to. */
  details?: string[];
  replyTo?: string;
  /** Same key: the provider sends once (e-mail). */
  idempotencyKey: string;
}

export interface NotificationRecipient {
  profileId: string;
  email: string | null;
}

export type DeliveryResult =
  | { status: "sent"; providerMessageId: string | null }
  | { status: "skipped"; reason: string }
  | { status: "failed"; error: string; retryable: boolean };

/** One delivery channel behind a provider-independent interface (G6). */
export interface NotificationChannel {
  id: NotificationChannelKind;
  isConfigured(): Promise<boolean>;
  send(message: NotificationMessage, recipient: NotificationRecipient): Promise<DeliveryResult>;
}
