import "server-only";
import { getEmailSender, type EmailSender } from "@/lib/email";
import { readEmailConfig } from "@/lib/email/config";
import { notificationEmail } from "@/lib/email/templates/notification";
import type { NotificationChannel } from "./types";

/** E-mail through the existing Resend sender (lib/email). */
export function emailChannel(sender: EmailSender = getEmailSender()): NotificationChannel {
  return {
    id: "EMAIL",
    isConfigured: async () => readEmailConfig().status === "configured",
    async send(message, recipient) {
      if (!recipient.email || recipient.email.endsWith("@users.invalid")) {
        return { status: "skipped", reason: "noAddress" };
      }
      const email = notificationEmail(message);
      const result = await sender.send({
        to: [recipient.email],
        ...email,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
        idempotencyKey: message.idempotencyKey,
      });
      if (result.status === "sent") return { status: "sent", providerMessageId: result.id };
      if (result.status === "skipped") return { status: "skipped", reason: "unconfigured" };
      return { status: "failed", error: result.code, retryable: result.retryable };
    },
  };
}
