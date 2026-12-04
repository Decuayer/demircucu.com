import { describe, expect, it } from "vitest";
import { enabledOAuthProviders, isProviderEnabled } from "./providers";
import { authErrorCode, SUPABASE_AUTH_ERRORS } from "./error-map";
import { ACTION_ERROR_CODES } from "@/lib/actions/result";

describe("OAuth providers", () => {
  it("keeps every provider off without its server flag", () => {
    expect(enabledOAuthProviders({})).toEqual([]);
  });

  it("turns each provider on only with its own flag set to true", () => {
    expect(enabledOAuthProviders({ AUTH_GOOGLE_ENABLED: "true" })).toEqual(["google"]);
    expect(enabledOAuthProviders({ AUTH_LINKEDIN_ENABLED: " true " })).toEqual(["linkedin_oidc"]);
    expect(isProviderEnabled("apple", { AUTH_APPLE_ENABLED: "true" })).toBe(true);
    expect(isProviderEnabled("google", { AUTH_GOOGLE_ENABLED: "1" })).toBe(false);
    expect(
      enabledOAuthProviders({
        AUTH_GOOGLE_ENABLED: "true",
        AUTH_LINKEDIN_ENABLED: "true",
        AUTH_APPLE_ENABLED: "true",
      }),
    ).toEqual(["google", "linkedin_oidc", "apple"]);
  });
});

describe("Supabase auth error codes", () => {
  it.each([
    ["invalid_credentials", "invalidCredentials"],
    ["email_not_confirmed", "emailNotConfirmed"],
    ["user_already_exists", "userAlreadyExists"],
    ["weak_password", "weakPassword"],
    ["same_password", "samePassword"],
    ["over_email_send_rate_limit", "rateLimited"],
    ["otp_expired", "linkExpired"],
    ["single_identity_not_deletable", "lastIdentity"],
  ])("%s -> %s", (code, expected) => {
    expect(authErrorCode({ code })).toBe(expected);
  });

  it("falls back to rate limiting for 429 and a generic error otherwise", () => {
    expect(authErrorCode({ status: 429 })).toBe("rateLimited");
    expect(authErrorCode({ code: "something_new", status: 400 })).toBe("serverError");
    expect(authErrorCode({})).toBe("serverError");
  });

  it("maps only to codes the client can translate", () => {
    for (const code of Object.values(SUPABASE_AUTH_ERRORS)) {
      expect(ACTION_ERROR_CODES).toContain(code);
    }
  });
});
