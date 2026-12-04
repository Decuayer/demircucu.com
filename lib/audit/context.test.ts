// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => request.headers) }));

const { requestContext } = await import("./context");

beforeEach(() => {
  request.headers = new Headers();
});

describe("requestContext", () => {
  it("uses the proxy's request id, the first forwarded IP and the user agent", async () => {
    request.headers = new Headers({
      "x-request-id": "6f1c2d3e-4a5b-4c6d-8e7f-001122334455",
      "x-forwarded-for": "2001:db8::7, 10.0.0.1",
      "user-agent": "x".repeat(600),
    });
    const context = await requestContext();
    expect(context.requestId).toBe("6f1c2d3e-4a5b-4c6d-8e7f-001122334455");
    expect(context.ipAddress).toBe("2001:db8::7");
    expect(context.userAgent).toHaveLength(512);
  });

  it("falls back to the platform id, then to a new id, and drops values that are not IPs", async () => {
    request.headers = new Headers({
      "x-request-id": "spoofed",
      "x-vercel-id": "icn1::abc-123",
      "x-forwarded-for": "not-an-ip",
    });
    expect(await requestContext()).toEqual({
      requestId: "icn1::abc-123",
      ipAddress: null,
      userAgent: null,
    });

    request.headers = new Headers({ "x-real-ip": "203.0.113.9" });
    const context = await requestContext();
    expect(context.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(context.ipAddress).toBe("203.0.113.9");
  });
});
