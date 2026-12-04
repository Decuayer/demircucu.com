import "server-only";
import { prisma } from "@/lib/prisma";
import { routing } from "@/i18n/routing";
import { absoluteUrl } from "@/lib/env/app-url";
import { getEmailSender, type EmailResult, type EmailSender } from "@/lib/email";
import { contactMessageEmail } from "@/lib/email/templates/contact-message";

/** Placeholder address the auth trigger stores for users without an e-mail. */
const NO_EMAIL_SUFFIX = "@users.invalid";

export interface StoredContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string | null;
  message: string;
  createdAt: Date;
}

/** Data the notification needs; the default reads it with Prisma. */
export interface ContactNotificationStore {
  findMessage(id: string): Promise<StoredContactMessage | null>;
  adminEmails(): Promise<string[]>;
}

export const prismaContactNotificationStore: ContactNotificationStore = {
  findMessage: (id) =>
    prisma.contactMessage.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, subject: true, message: true, createdAt: true },
    }),
  adminEmails: async () => {
    const admins = await prisma.profile.findMany({
      where: { role: "ADMIN" },
      select: { email: true },
    });
    return admins.map((admin) => admin.email);
  },
};

export type ContactNotificationResult =
  EmailResult | { status: "skipped"; reason: "notFound" | "noRecipients" };

/**
 * E-mails the admins about a new contact message. Runs after the response (`after()`), so it
 * never fails the visitor's submission: every error becomes a result and is logged without
 * personal data. The message id is the idempotency key, so a repeated call sends once.
 */
export async function notifyAdminsOfContactMessage(
  messageId: string,
  deps: { store?: ContactNotificationStore; sender?: EmailSender } = {},
): Promise<ContactNotificationResult> {
  const store = deps.store ?? prismaContactNotificationStore;
  try {
    const [message, adminEmails] = await Promise.all([
      store.findMessage(messageId),
      store.adminEmails(),
    ]);
    if (!message) return { status: "skipped", reason: "notFound" };
    const recipients = adminEmails.filter((email) => !email.endsWith(NO_EMAIL_SUFFIX));
    if (recipients.length === 0) return { status: "skipped", reason: "noRecipients" };

    const locale = routing.defaultLocale;
    const email = contactMessageEmail(
      {
        name: message.name,
        email: message.email,
        subject: message.subject,
        message: message.message,
        receivedAt: message.createdAt,
        adminUrl: absoluteUrl(`/${locale}/admin/contacts`),
      },
      locale,
    );
    const sender = deps.sender ?? getEmailSender();
    const result = await sender.send({
      to: recipients,
      ...email,
      // Replying to the notice answers the visitor directly.
      replyTo: message.email,
      idempotencyKey: `contact-message/${message.id}`,
    });
    if (result.status === "failed") {
      console.error("[contact] admin notification failed:", result.code);
    }
    return result;
  } catch (error) {
    console.error(
      "[contact] admin notification failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return { status: "failed", code: "providerError", retryable: true };
  }
}
