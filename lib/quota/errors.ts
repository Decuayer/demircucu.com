export type QuotaFailure =
  "imageTooLarge" | "dailyImageLimit" | "storageQuotaExceeded" | "dailyLimitReached";

/** A limit was reached; server actions turn it into `{ error: code }`. */
export class QuotaError extends Error {
  constructor(readonly code: QuotaFailure) {
    super(`Quota: ${code}`);
    this.name = "QuotaError";
  }
}
