export type AdminRuleFailure = "selfBan" | "lastAdmin" | "authProviderFailed";

export class AdminRuleError extends Error {
  constructor(readonly code: AdminRuleFailure) {
    super(`Admin rule: ${code}`);
    this.name = "AdminRuleError";
  }
}

/** A missing user; actions map it to `notFound`. */
export class UserNotFound extends Error {
  constructor() {
    super("User not found");
    this.name = "UserNotFound";
  }
}
