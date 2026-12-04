// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const claims = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: claims.value ? { claims: claims.value } : null }) },
  }),
}));

const { proxy } = await import("./proxy");

const signedIn = (url: string, init?: { method?: string }) =>
  new NextRequest(url, { ...init, headers: { cookie: "sb-project-auth-token=x" } });

afterEach(() => {
  claims.value = null;
});

describe("proxy onboarding redirect", () => {
  it("sends a signed-in user without the onboarded claim to onboarding, keeping the target", async () => {
    claims.value = { sub: "u1", app_metadata: {} };
    const response = await proxy(signedIn("https://demircucu.test/en/blog?tag=x"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/en/onboarding");
    expect(location.searchParams.get("next")).toBe("/en/blog?tag=x");
  });

  it("lets onboarded users, the onboarding page, auth pages and actions through", async () => {
    claims.value = { sub: "u1", app_metadata: { onboarded: true } };
    expect((await proxy(signedIn("https://demircucu.test/tr/blog"))).status).not.toBe(307);
    claims.value = { sub: "u1", app_metadata: {} };
    for (const path of ["/tr/onboarding", "/tr/auth/login"]) {
      expect(
        (await proxy(signedIn(`https://demircucu.test${path}`))).headers.get("location"),
      ).toBeNull();
    }
    const action = await proxy(signedIn("https://demircucu.test/tr/blog", { method: "POST" }));
    expect(action.headers.get("location")).toBeNull();
  });

  it("sends anonymous visitors of the onboarding page to sign in", async () => {
    const response = await proxy(new NextRequest("https://demircucu.test/tr/onboarding"));
    expect(response.headers.get("location")).toContain("/tr/auth/login");
  });
});
