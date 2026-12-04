export type AuthFailure =
  "unauthenticated" | "forbidden" | "banned" | "onboardingRequired" | "emailNotVerified";

const MESSAGES: Record<AuthFailure, string> = {
  unauthenticated: "Authentication required",
  forbidden: "Insufficient permissions",
  banned: "Account is banned",
  onboardingRequired: "Onboarding is not complete",
  emailNotVerified: "E-mail address is not verified",
};

/** Thrown by guards; server actions turn it into an `{ error }` result. */
export class AuthorizationError extends Error {
  constructor(readonly code: AuthFailure) {
    super(MESSAGES[code]);
    this.name = "AuthorizationError";
  }

  /** HTTP status for route handlers: 401 without a session, 403 otherwise. */
  get status(): 401 | 403 {
    return this.code === "unauthenticated" ? 401 : 403;
  }
}
