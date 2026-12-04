// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readEmailConfig } from "./config";
import { createResendSender, RESEND_ENDPOINT } from "./resend";
import { escapeHtml, escapeMultiline, singleLine } from "./html";
import { getEmailSender } from "./index";
import { contactMessageEmail } from "./templates/contact-message";
import type { EmailMessage } from "./types";

// A fake key with no entropy, so secret scanners do not mistake it for a real one.
const KEY = `re_${"x".repeat(24)}`;
const config = { apiKey: KEY, from: "Demir Cücü <no-reply@mail.example.com>" };

const message: EmailMessage = {
  to: ["admin@example.com"],
  subject: "Hello",
  text: "Body",
  html: "<p>Body</p>",
};

function fakeFetch(respond: () => Response | Promise<Response>) {
  return vi.fn<typeof fetch>(async () => respond());
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.restoreAllMocks());

describe("readEmailConfig", () => {
  it("is unconfigured without key and sender", () => {
    expect(readEmailConfig({})).toEqual({ status: "unconfigured" });
    expect(readEmailConfig({ RESEND_API_KEY: " ", EMAIL_FROM: "" })).toEqual({
      status: "unconfigured",
    });
  });

  it("accepts a plain address or a display name with an address", () => {
    for (const from of ["no-reply@mail.example.com", "Demir Cücü <no-reply@mail.example.com>"]) {
      expect(readEmailConfig({ RESEND_API_KEY: KEY, EMAIL_FROM: from })).toEqual({
        status: "configured",
        config: { apiKey: KEY, from },
      });
    }
  });

  it("keeps an optional reply-to address", () => {
    const state = readEmailConfig({
      RESEND_API_KEY: KEY,
      EMAIL_FROM: "no-reply@mail.example.com",
      EMAIL_REPLY_TO: "hello@example.com",
    });
    expect(state).toMatchObject({ status: "configured", config: { replyTo: "hello@example.com" } });
  });

  it("reports invalid or partial settings by variable name only", () => {
    expect(readEmailConfig({ RESEND_API_KEY: KEY })).toEqual({
      status: "invalid",
      variables: ["EMAIL_FROM"],
    });
    expect(
      readEmailConfig({
        RESEND_API_KEY: "sk_wrong",
        EMAIL_FROM: "Evil\r\nBcc: x@y.z <a@b.co>",
        EMAIL_REPLY_TO: "nope",
      }),
    ).toEqual({ status: "invalid", variables: ["EMAIL_FROM", "EMAIL_REPLY_TO", "RESEND_API_KEY"] });
  });
});

describe("getEmailSender", () => {
  it("skips every send when e-mail is not configured", async () => {
    await expect(getEmailSender({}).send(message)).resolves.toEqual({
      status: "skipped",
      reason: "unconfigured",
    });
  });

  it("logs the names of invalid variables, never their values", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const sender = getEmailSender({ RESEND_API_KEY: "re_secret_value_x", EMAIL_FROM: "bad" });
    await expect(sender.send(message)).resolves.toMatchObject({ status: "skipped" });
    expect(log.mock.calls.flat().join(" ")).toContain("EMAIL_FROM");
    expect(log.mock.calls.flat().join(" ")).not.toContain("re_secret_value_x");
  });

  it("uses Resend when configured", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ id: "em_1" }));
    const sender = getEmailSender({ RESEND_API_KEY: KEY, EMAIL_FROM: "a@mail.example.com" });
    await expect(sender.send(message)).resolves.toEqual({ status: "sent", id: "em_1" });
    expect(fetchSpy).toHaveBeenCalledWith(RESEND_ENDPOINT, expect.anything());
  });
});

describe("createResendSender", () => {
  it("posts the message with the key, sender and idempotency key", async () => {
    const fetchFn = fakeFetch(() => json({ id: "em_123" }));
    const sender = createResendSender(
      { ...config, replyTo: "hello@example.com" },
      { fetch: fetchFn },
    );

    const result = await sender.send({ ...message, idempotencyKey: "contact-message/abc" });

    expect(result).toEqual({ status: "sent", id: "em_123" });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.headers).toMatchObject({
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      "idempotency-key": "contact-message/abc",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      from: config.from,
      to: ["admin@example.com"],
      subject: "Hello",
      text: "Body",
      html: "<p>Body</p>",
      reply_to: "hello@example.com",
    });
  });

  it("lets the message override the configured reply-to and omits an absent one", async () => {
    const fetchFn = fakeFetch(() => json({ id: "em_1" }));
    await createResendSender(config, { fetch: fetchFn }).send(message);
    expect(JSON.parse(String(fetchFn.mock.calls[0]![1]?.body))).not.toHaveProperty("reply_to");

    await createResendSender({ ...config, replyTo: "a@example.com" }, { fetch: fetchFn }).send({
      ...message,
      replyTo: "visitor@example.org",
    });
    expect(JSON.parse(String(fetchFn.mock.calls[1]![1]?.body)).reply_to).toBe(
      "visitor@example.org",
    );
  });

  it("rejects invalid messages without calling the provider", async () => {
    const fetchFn = fakeFetch(() => json({ id: "x" }));
    const sender = createResendSender(config, { fetch: fetchFn });
    for (const bad of [
      { ...message, to: [] },
      { ...message, to: ["not-an-address"] },
      { ...message, subject: "Hi\r\nBcc: victim@example.com" },
      { ...message, replyTo: "nope" },
    ]) {
      await expect(sender.send(bad)).resolves.toEqual({
        status: "failed",
        code: "invalidMessage",
        retryable: false,
      });
    }
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    [429, "rateLimited", true],
    [409, "conflict", true],
    [500, "providerError", true],
    [503, "providerError", true],
    [401, "rejected", false],
    [403, "rejected", false],
    [422, "rejected", false],
  ] as const)("maps HTTP %i to %s (retryable: %s)", async (status, code, retryable) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchFn = fakeFetch(() =>
      json({ name: "validation_error", message: "to: a@b.c" }, status),
    );
    const result = await createResendSender(config, { fetch: fetchFn }).send(message);
    expect(result).toEqual({ status: "failed", code, retryable });
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("validation_error");
    expect(logged).not.toContain("a@b.c");
    expect(logged).not.toContain(KEY);
  });

  it("treats an unreadable success body as final", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchFn = fakeFetch(() => new Response("<html>", { status: 200 }));
    await expect(createResendSender(config, { fetch: fetchFn }).send(message)).resolves.toEqual({
      status: "failed",
      code: "invalidResponse",
      retryable: false,
    });
  });

  it("reports network errors and timeouts as retryable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const network = createResendSender(config, {
      fetch: vi.fn<typeof fetch>(async () => {
        throw new TypeError("fetch failed");
      }),
    });
    await expect(network.send(message)).resolves.toEqual({
      status: "failed",
      code: "network",
      retryable: true,
    });

    const slow = createResendSender(config, {
      timeoutMs: 5,
      fetch: vi.fn<typeof fetch>(
        (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      ),
    });
    await expect(slow.send(message)).resolves.toEqual({
      status: "failed",
      code: "timeout",
      retryable: true,
    });
  });
});

describe("html helpers", () => {
  it("escapes markup and quotes", () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
  });

  it("keeps line breaks of escaped text", () => {
    expect(escapeMultiline("a<b\r\nc\nd")).toBe("a&lt;b<br />c<br />d");
  });

  it("flattens and truncates single lines", () => {
    expect(singleLine("a\r\nBcc: x\t y", 100)).toBe("a Bcc: x y");
    expect(singleLine("abcdef", 4)).toBe("abc…");
  });
});

describe("contactMessageEmail", () => {
  const input = {
    name: "<script>alert(1)</script>\r\nBcc: x@example.com",
    email: "visitor@example.org",
    subject: 'Teklif <img src=x onerror="y">',
    message: "Merhaba,\n<b>kalın</b> değil",
    receivedAt: new Date("2026-12-04T09:30:00Z"),
    adminUrl: "https://demircucu.com/tr/admin/contacts",
  };

  it("renders Turkish and English texts", () => {
    const tr = contactMessageEmail(input, "tr");
    const en = contactMessageEmail(input, "en");
    expect(tr.subject).toMatch(/^Yeni iletişim mesajı: /);
    expect(en.subject).toMatch(/^New contact message: /);
    expect(tr.html).toContain('<html lang="tr">');
    expect(en.text).toContain("Open the message in the admin panel: https://demircucu.com/");
    // Istanbul time, not UTC.
    expect(tr.text).toContain("12:30");
  });

  it("escapes every visitor value in the HTML and keeps the subject on one line", () => {
    const { subject, html, text } = contactMessageEmail(input, "tr");
    expect(subject).not.toMatch(/[\r\n]/);
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Merhaba,<br />&lt;b&gt;kalın&lt;/b&gt; değil");
    expect(text).toContain("<b>kalın</b> değil");
  });

  it("names a missing subject", () => {
    const { subject } = contactMessageEmail({ ...input, subject: null }, "en");
    expect(subject).toContain("(no subject)");
  });
});
