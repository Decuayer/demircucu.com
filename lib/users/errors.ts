export type UsernameFailure = "usernameTaken" | "usernameCooldown";

/** A username that cannot be taken now; server actions turn it into `{ error: code }`. */
export class UsernameError extends Error {
  constructor(readonly code: UsernameFailure) {
    super(code === "usernameTaken" ? "Username is taken" : "Username change is on cooldown");
    this.name = "UsernameError";
  }
}
