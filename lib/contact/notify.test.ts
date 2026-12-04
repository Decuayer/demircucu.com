// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { EmailMessage, EmailResult } from "@/lib/email";
import type { ContactNotificationStore as Store, StoredContactMessage as Stored } from "./notify";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { notifyAdminsOfContactMessage } = await import("./notify");

const stored: Stored = {
  id: "msg_1",
  name: "Ayşe",
  email: "ayse@example.org",
  subject: "Merhaba",
  message: "Bir sorum var.",
  createdAt: new Date("2026-12-04T09:00:00Z"),
};

function store(message: Stored | null, admins: string[]): Store {
  return { findMessage: async () => message, adminEmails: async () => admins };
}

function sender(result: EmailResult) {
  const sent: EmailMessage[] = [];
  const send = vi.fn(async (message: EmailMessage) => {
    sent.push(message);
    return result;
  });
  return { sent, send };
}

describe("notifyAdminsOfContactMessage", () => {
  it("e-mails every admin with a reply-to of the visitor and the message id as key", async () => {
    const mail = sender({ status: "sent", id: "em_1" });
    const result = await notifyAdminsOfContactMessage("msg_1", {
      store: store(stored, ["owner@example.com", "second@example.com"]),
      sender: mail,
    });

    expect(result).toEqual({ status: "sent", id: "em_1" });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({
      to: ["owner@example.com", "second@example.com"],
      replyTo: "ayse@example.org",
      idempotencyKey: "contact-message/msg_1",
    });
    expect(mail.sent[0]?.text).toContain("Bir sorum var.");
    expect(mail.sent[0]?.text).toContain("/tr/admin/contacts");
  });

  it("skips admins without a real address and sends nothing without recipients", async () => {
    const mail = sender({ status: "sent", id: "x" });
    const result = await notifyAdminsOfContactMessage("msg_1", {
      store: store(stored, ["uuid@users.invalid"]),
      sender: mail,
    });
    expect(result).toEqual({ status: "skipped", reason: "noRecipients" });
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("skips a message that no longer exists", async () => {
    const mail = sender({ status: "sent", id: "x" });
    await expect(
      notifyAdminsOfContactMessage("gone", { store: store(null, ["a@example.com"]), sender: mail }),
    ).resolves.toEqual({ status: "skipped", reason: "notFound" });
  });

  it("passes an unconfigured sender through as skipped", async () => {
    const result = await notifyAdminsOfContactMessage("msg_1", {
      store: store(stored, ["a@example.com"]),
      sender: sender({ status: "skipped", reason: "unconfigured" }),
    });
    expect(result).toEqual({ status: "skipped", reason: "unconfigured" });
  });

  it("never throws and logs no personal data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = sender({ status: "failed", code: "rateLimited", retryable: true });
    await expect(
      notifyAdminsOfContactMessage("msg_1", {
        store: store(stored, ["a@example.com"]),
        sender: failing,
      }),
    ).resolves.toEqual({ status: "failed", code: "rateLimited", retryable: true });

    const broken: Store = {
      findMessage: async () => {
        throw new Error("connection refused for ayse@example.org");
      },
      adminEmails: async () => ["a@example.com"],
    };
    await expect(
      notifyAdminsOfContactMessage("msg_1", { store: broken, sender: failing }),
    ).resolves.toEqual({ status: "failed", code: "providerError", retryable: true });

    const logged = log.mock.calls.flat().join(" ");
    expect(logged).not.toContain("ayse@example.org");
    expect(logged).not.toContain("a@example.com");
    log.mockRestore();
  });
});
