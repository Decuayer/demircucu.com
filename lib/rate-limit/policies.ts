/**
 * Rate limit policies. Fixed windows; every bucket key is hashed before it is stored.
 * Limits are per identifier (IP address, user id or e-mail address, see the callers).
 */
export interface RateLimitPolicy {
  /** Stable bucket name; part of the stored key. */
  name: string;
  limit: number;
  windowSeconds: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const RATE_LIMITS = {
  loginPerIp: { name: "login-ip", limit: 20, windowSeconds: 15 * MINUTE },
  // Per account and IP: stops guessing from one source without letting others lock the account.
  loginPerAccountIp: { name: "login-account-ip", limit: 5, windowSeconds: 15 * MINUTE },
  // Per account across all IPs: a high ceiling against distributed guessing only.
  loginPerAccount: { name: "login-account", limit: 50, windowSeconds: 15 * MINUTE },
  registerPerIp: { name: "register-ip", limit: 3, windowSeconds: HOUR },
  passwordResetPerIp: { name: "reset-ip", limit: 5, windowSeconds: HOUR },
  passwordResetPerAccount: { name: "reset-account", limit: 3, windowSeconds: HOUR },
  contactPerIp: { name: "contact-ip", limit: 3, windowSeconds: 10 * MINUTE },
  contactPerIpDaily: { name: "contact-ip-day", limit: 10, windowSeconds: DAY },
  commentPerUser: { name: "comment-user", limit: 5, windowSeconds: MINUTE },
  commentPerUserDaily: { name: "comment-user-day", limit: 50, windowSeconds: DAY },
  likePerUser: { name: "like-user", limit: 30, windowSeconds: MINUTE },
  // Denied-access audit records: sampled per actor (or IP), so a flood cannot fill the log.
  auditDenied: { name: "audit-denied", limit: 20, windowSeconds: 10 * MINUTE },
  // Failed sign-in audit records per IP address (the burst itself is what matters).
  auditAuthFailure: { name: "audit-auth-failure", limit: 20, windowSeconds: 10 * MINUTE },
  // Live username availability checks while typing (debounced in the browser).
  usernameCheckPerUser: { name: "username-check-user", limit: 60, windowSeconds: MINUTE },
  usernameCheckPerIp: { name: "username-check-ip", limit: 120, windowSeconds: MINUTE },
  // Failed password sign-ins on one admin account before a security notification.
  adminLoginFailures: { name: "admin-login-failures", limit: 5, windowSeconds: 15 * MINUTE },
  // Users' image uploads and URL imports (signing, completing, importing).
  userMediaPerUser: { name: "user-media-user", limit: 30, windowSeconds: 10 * MINUTE },
  userMediaImportPerUser: { name: "user-media-import-user", limit: 10, windowSeconds: 10 * MINUTE },
  // Starting a social sign-in or an account link.
  oauthStartPerIp: { name: "oauth-start-ip", limit: 20, windowSeconds: 10 * MINUTE },
  // Analytics beacons: a page view, its engagement beacon and a few clicks per page.
  trackPerIp: { name: "track-ip", limit: 60, windowSeconds: MINUTE },
} as const satisfies Record<string, RateLimitPolicy>;

/** Rows older than this are removed opportunistically; longer than the longest window. */
export const RATE_LIMIT_RETENTION_SECONDS = DAY + HOUR;
