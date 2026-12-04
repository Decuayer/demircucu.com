// @vitest-environment node
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { isRequestId, REQUEST_ID_HEADER } from "@/lib/http/request-id";

/** What Next.js does with a proxy response: the request headers the app will see. */
function forwardedRequestHeaders(response: Response): Map<string, string> | null {
  const override = response.headers.get("x-middleware-override-headers");
  if (!override) return null;
  const forwarded = new Map<string, string>();
  for (const key of override.split(",")) {
    const value = response.headers.get(`x-middleware-request-${key.trim()}`);
    if (value !== null) forwarded.set(key.trim(), value);
  }
  return forwarded;
}

describe("proxy request id", () => {
  it("forwards a fresh id together with next-intl's locale on a normal page", async () => {
    const response = await proxy(new NextRequest("https://demircucu.test/tr/blog"));
    const forwarded = forwardedRequestHeaders(response);
    expect(forwarded).not.toBeNull();
    expect(isRequestId(forwarded?.get(REQUEST_ID_HEADER))).toBe(true);
    // next-intl's own request header survives next to ours.
    expect(forwarded?.get("x-next-intl-locale")).toBe("tr");
    expect(response.headers.get(REQUEST_ID_HEADER)).toBe(forwarded?.get(REQUEST_ID_HEADER));
  });

  it("forwards the id through next-intl's rewrite as well", async () => {
    const response = await proxy(
      new NextRequest("https://demircucu.test/tr/blog/", {
        headers: { cookie: "NEXT_LOCALE=tr" },
      }),
    );
    const forwarded = forwardedRequestHeaders(response);
    if (forwarded) expect(isRequestId(forwarded.get(REQUEST_ID_HEADER))).toBe(true);
    expect(isRequestId(response.headers.get(REQUEST_ID_HEADER))).toBe(true);
  });

  it("replaces a client-supplied id", async () => {
    const spoofed = "00000000-0000-4000-8000-000000000000";
    const response = await proxy(
      new NextRequest("https://demircucu.test/en", { headers: { [REQUEST_ID_HEADER]: spoofed } }),
    );
    const id = forwardedRequestHeaders(response)?.get(REQUEST_ID_HEADER);
    expect(isRequestId(id)).toBe(true);
    expect(id).not.toBe(spoofed);
  });

  it("gives every request its own id", async () => {
    const ids = await Promise.all(
      [1, 2, 3].map(async () =>
        (await proxy(new NextRequest("https://demircucu.test/tr"))).headers.get(REQUEST_ID_HEADER),
      ),
    );
    expect(new Set(ids).size).toBe(3);
  });

  it("still sends anonymous visitors of /admin to the login page", async () => {
    const response = await proxy(new NextRequest("https://demircucu.test/tr/admin"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/tr/auth/login");
    expect(isRequestId(response.headers.get(REQUEST_ID_HEADER))).toBe(true);
  });
});
