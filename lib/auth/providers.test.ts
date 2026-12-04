import { describe, expect, it } from "vitest";
import { enabledOAuthProviders, isAppleEnabled, isProviderEnabled } from "./providers";
import { authErrorCode, SUPABASE_AUTH_ERRORS } from "./error-map";
import { ACTION_ERROR_CODES } from "@/lib/actions/result";

describe("OAuth providers", () => {
  it("has Google and LinkedIn on, Apple only with the server flag", () => {
    expect(enabledOAuthProviders({})).toEqual(["google", "linkedin_oidc"]);
    expect(isAppleEnabled({ AUTH_APPLE_ENABLED: "1" })).toBe(false);
    expect(isProviderEnabled("apple", { AUTH_APPLE_ENABLED: " true " })).toBe(true);
    expect(enabledOAuthProviders({ AUTH_APPLE_ENABLED: "true" })).toContain("apple");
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
