// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Landing point of Supabase e-mail links and OAuth: a valid token or code signs the visitor in
 * and continues to a same-site `next`; anything else goes to the login page.
 */

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));
const verifyOtp = vi.fn();
const exchangeCodeForSession = vi.fn();
const getUser = vi.fn(async () => ({ data: { user: null } }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ auth: { verifyOtp, exchangeCodeForSession, getUser } }),
}));
vi.mock("@/lib/audit/record", () => ({
  actorOf: vi.fn(),
  ANONYMOUS_ACTOR: { id: null, type: "ANONYMOUS", role: null },
  recordEvent: vi.fn(async () => {}),
}));
vi.mock("@/lib/auth/profile-repair", () => ({ ensureProfile: vi.fn() }));

const { GET } = await import("./route");

async function call(locale: string, query: string) {
  const response = await GET(
    new NextRequest(`https://site.test/${locale}/auth/callback?${query}`),
    {
      params: Promise.resolve({ locale }),
    },
  );
  return { status: response.status, location: response.headers.get("location") };
}

const LOGIN_ERROR = "https://site.test/tr/auth/login?error=callback";

beforeEach(() => {
  verifyOtp.mockReset().mockResolvedValue({ error: null });
  exchangeCodeForSession.mockReset().mockResolvedValue({
    data: { user: { id: "u1", app_metadata: { provider: "google" } }, session: {} },
    error: null,
  });
});

describe("GET /[locale]/auth/callback", () => {
  it("verifies an e-mail token and continues to next", async () => {
    const result = await call("tr", "token_hash=h1&type=recovery&next=/tr/auth/reset-password");
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "h1", type: "recovery" });
    expect(result).toEqual({
      status: 307,
      location: "https://site.test/tr/auth/reset-password",
    });
  });

  it("exchanges an OAuth / PKCE code and keeps next's query", async () => {
    const result = await call("en", "code=c1&next=/en/blog/x?page=2");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("c1");
    expect(result.location).toBe("https://site.test/en/blog/x?page=2");
  });

  it("never redirects off the site: unsafe next values fall back to the locale home", async () => {
    for (const next of [
      "https://evil.test",
      "//evil.test/tr",
      "/\\evil.test",
      "/blog",
      "javascript:alert(1)",
    ]) {
      const result = await call("tr", `code=c1&next=${encodeURIComponent(next)}`);
      expect(result.location, next).toBe("https://site.test/tr");
    }
  });

  it("sends failures and incomplete links to the login page", async () => {
    verifyOtp.mockResolvedValueOnce({ error: new Error("expired") });
    expect((await call("tr", "token_hash=h1&type=signup")).location).toBe(LOGIN_ERROR);
    exchangeCodeForSession.mockResolvedValueOnce({ error: new Error("no verifier") });
    expect((await call("tr", "code=c1")).location).toBe(LOGIN_ERROR);
    // An unknown OTP type or no token at all does not reach Supabase.
    expect((await call("tr", "token_hash=h1&type=sms")).location).toBe(LOGIN_ERROR);
    expect((await call("tr", "")).location).toBe(LOGIN_ERROR);
    expect(verifyOtp).toHaveBeenCalledTimes(1);
  });

  it("uses the default locale for an unknown locale segment", async () => {
    expect((await call("xx", "")).location).toBe(LOGIN_ERROR);
  });
});
