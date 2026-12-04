import { afterTasks } from "../helpers/action-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { seed } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";
import { RESEND_ENDPOINT } from "@/lib/email/resend";

const contact = await import("@/app/actions/contact");

const message = {
  name: "Ayşe Yılmaz",
  email: "ayse@example.org",
  subject: "İş birliği",
  message: "Merhaba, bir proje hakkında konuşmak isterim.",
};

async function runAfterTasks() {
  const tasks = afterTasks.splice(0);
  return Promise.all(tasks.map((task) => task()));
}

describe("contact form admin notification", () => {
  beforeEach(async () => {
    await resetDatabase();
    await seed(prisma);
    afterTasks.length = 0;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("stores the message, then e-mails the admins through Resend after the response", async () => {
    // A fake key with no entropy, so secret scanners do not mistake it for a real one.
    vi.stubEnv("RESEND_API_KEY", `re_${"x".repeat(24)}`);
    vi.stubEnv("EMAIL_FROM", "demircucu.com <no-reply@mail.example.com>");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ id: "em_integration" }));

    expect(await contact.submitContactMessage(message)).toEqual({ success: true });
    const stored = await prisma.contactMessage.findFirstOrThrow();
    expect(fetchSpy).not.toHaveBeenCalled();

    const [result] = await runAfterTasks();
    expect(result).toEqual({ status: "sent", id: "em_integration" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init?.headers).toMatchObject({ "idempotency-key": `contact-message/${stored.id}` });
    const body = JSON.parse(String(init?.body));
    // The seeded admin only; the seeded USER profile gets nothing.
    expect(body.to).toEqual(["admin@example.test"]);
    expect(body.reply_to).toBe("ayse@example.org");
    expect(body.text).toContain(message.message);
  });

  it("keeps the submission successful when e-mail is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    expect(await contact.submitContactMessage(message)).toEqual({ success: true });
    const [result] = await runAfterTasks();
    expect(result).toEqual({ status: "skipped", reason: "unconfigured" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await prisma.contactMessage.count()).toBe(1);
  });

  it("schedules nothing for a honeypot submission", async () => {
    expect(
      await contact.submitContactMessage({ ...message, website: "https://spam.test" }),
    ).toEqual({ success: true });
    expect(afterTasks).toHaveLength(0);
  });
});
