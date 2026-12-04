import type { ActionErrorCode } from "@/lib/actions/result";

/**
 * Supabase Auth error codes (`error.code`) to the app's error codes, which are i18n keys under
 * `errors.*` (G9). The provider's own message is never shown. Unknown codes become
 * `serverError`. Sign-in uses its own, narrower mapping so a response never reveals whether an
 * account exists (app/actions/auth.ts).
 */
export const SUPABASE_AUTH_ERRORS: Readonly<Record<string, ActionErrorCode>> = {
  invalid_credentials: "invalidCredentials",
  email_not_confirmed: "emailNotConfirmed",
  user_already_exists: "userAlreadyExists",
  email_exists: "userAlreadyExists",
  weak_password: "weakPassword",
  same_password: "samePassword",
  over_email_send_rate_limit: "rateLimited",
  over_request_rate_limit: "rateLimited",
  over_sms_send_rate_limit: "rateLimited",
  otp_expired: "linkExpired",
  flow_state_expired: "linkExpired",
  flow_state_not_found: "linkExpired",
  bad_code_verifier: "linkExpired",
  email_address_invalid: "invalidInput",
  validation_failed: "invalidInput",
  identity_already_exists: "identityInUse",
  single_identity_not_deletable: "lastIdentity",
  manual_linking_disabled: "linkingDisabled",
  provider_disabled: "providerDisabled",
  email_provider_disabled: "providerDisabled",
  signup_disabled: "providerDisabled",
  user_banned: "banned",
  session_not_found: "unauthenticated",
  reauthentication_needed: "reauthenticationNeeded",
};

export interface AuthErrorLike {
  code?: string | undefined;
  status?: number | undefined;
}

export function authErrorCode(error: AuthErrorLike): ActionErrorCode {
  const mapped = error.code ? SUPABASE_AUTH_ERRORS[error.code] : undefined;
  if (mapped) return mapped;
  if (error.status === 429) return "rateLimited";
  return "serverError";
}
