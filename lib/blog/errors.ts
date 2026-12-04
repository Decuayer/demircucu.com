export type BlogFailure =
  | "notEditable"
  | "invalidTransition"
  | "incomplete"
  | "missingAltText"
  | "tooManyImages"
  | "imageNotOwned"
  | "unknownTag"
  | "contentTooLong"
  | "pendingLimit"
  | "autosaveTooSoon"
  | "reasonRequired";

/** A community blog rule refused the request; server actions turn it into `{ error: code }`. */
export class BlogError extends Error {
  constructor(
    readonly code: BlogFailure,
    readonly fields?: string[],
  ) {
    super(`Blog: ${code}`);
    this.name = "BlogError";
  }
}

/** A missing post, or someone else's (never told apart); actions map it to `notFound`. */
export class BlogNotFound extends Error {
  constructor() {
    super("Post not found");
    this.name = "BlogNotFound";
  }
}
