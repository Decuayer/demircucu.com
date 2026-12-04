import { ZodError } from "zod";
import { AuthorizationError } from "@/lib/auth/errors";
import { UnknownMediaError } from "@/lib/media/usage-errors";
import { TagCycleError, TagInUseError } from "@/lib/tags/errors";
import { UsernameError } from "@/lib/users/errors";
import { QuotaError } from "@/lib/quota/errors";
import { BlogError, BlogNotFound } from "@/lib/blog/errors";
import { AdminRuleError, UserNotFound } from "@/lib/admin/errors";
import { NotificationConfigError } from "@/lib/notifications/errors";

/**
 * Error codes returned by server actions. They are i18n keys under `errors.*`; the client
 * translates them. Internal details (Prisma, Supabase, stack traces) never reach the browser.
 */
export const ACTION_ERROR_CODES = [
  "unauthenticated",
  "forbidden",
  "banned",
  "onboardingRequired",
  "emailNotVerified",
  "invalidInput",
  "notFound",
  "conflict",
  "rateLimited",
  "invalidCredentials",
  "emailNotConfirmed",
  "weakPassword",
  "samePassword",
  "userAlreadyExists",
  "linkExpired",
  "identityInUse",
  "lastIdentity",
  "linkingDisabled",
  "providerDisabled",
  "reauthenticationNeeded",
  "usernameTaken",
  "usernameCooldown",
  "imageTooLarge",
  "dailyImageLimit",
  "storageQuotaExceeded",
  "dailyLimitReached",
  "blockedUrl",
  "fetchFailed",
  "notEditable",
  "invalidTransition",
  "incomplete",
  "missingAltText",
  "tooManyImages",
  "imageNotOwned",
  "unknownTag",
  "contentTooLong",
  "pendingLimit",
  "autosaveTooSoon",
  "reasonRequired",
  "selfBan",
  "lastAdmin",
  "authProviderFailed",
  "secretsRequired",
  "channelNotVerified",
  "secretsKeyMissing",
  "unsupportedType",
  "tooLarge",
  "mediaInUse",
  "tagInUse",
  "tagCycle",
  "serverError",
] as const;

export type ActionErrorCode = (typeof ACTION_ERROR_CODES)[number];

export type FieldErrors = Record<string, string[]>;

export type ActionFailure = {
  success?: false;
  error: ActionErrorCode;
  fieldErrors?: FieldErrors;
};
export type ActionSuccess<T> = { success: true; error?: undefined } & T;
export type ActionResult<T extends object = object> = ActionSuccess<T> | ActionFailure;

export function ok(): ActionSuccess<object>;
export function ok<T extends object>(data: T): ActionSuccess<T>;
export function ok<T extends object>(data?: T): ActionSuccess<T | object> {
  return { success: true, ...(data ?? {}) };
}

export function fail(error: ActionErrorCode, fieldErrors?: FieldErrors): ActionFailure {
  return fieldErrors ? { error, fieldErrors } : { error };
}

function isPrismaKnownError(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === code
  );
}

/**
 * Maps any thrown value to a safe failure. Unexpected errors are logged server-side with a
 * label and reported to the client as `serverError` only.
 */
export function toActionFailure(error: unknown, label: string): ActionFailure {
  if (error instanceof AuthorizationError) return fail(error.code);
  if (error instanceof ZodError) return fail("invalidInput", flattenZodError(error));
  if (error instanceof UnknownMediaError) return fail("invalidInput");
  if (error instanceof UsernameError) return fail(error.code);
  if (error instanceof QuotaError) return fail(error.code);
  if (error instanceof BlogNotFound || error instanceof UserNotFound) return fail("notFound");
  if (error instanceof AdminRuleError) return fail(error.code);
  if (error instanceof NotificationConfigError) return fail(error.code);
  if (error instanceof BlogError) {
    return error.fields ? fail(error.code, { _: error.fields }) : fail(error.code);
  }
  if (error instanceof TagInUseError) return fail("tagInUse");
  if (error instanceof TagCycleError) return fail("tagCycle");
  // Tag integrity triggers (SQLSTATE 23514); the message names the constraint.
  const message = error instanceof Error ? error.message : "";
  if (message.includes("tag tree cycle")) return fail("tagCycle");
  if (/equals a tag slug|is already an alias/.test(message)) return fail("conflict");
  if (isPrismaKnownError(error, "P2002")) return fail("conflict");
  // Foreign key violation: a media path or relation that does not exist.
  if (isPrismaKnownError(error, "P2003")) return fail("invalidInput");
  if (isPrismaKnownError(error, "P2025")) return fail("notFound");
  console.error(`[action:${label}]`, error);
  return fail("serverError");
}

export function flattenZodError(error: ZodError): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
