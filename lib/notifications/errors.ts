export type NotificationFailure = "secretsRequired" | "channelNotVerified" | "secretsKeyMissing";

export class NotificationConfigError extends Error {
  constructor(readonly code: NotificationFailure) {
    super(`Notification channel: ${code}`);
    this.name = "NotificationConfigError";
  }
}
