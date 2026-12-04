import "server-only";
import { NextResponse } from "next/server";
import type { Profile } from "@prisma/client";
import { AuthorizationError } from "./errors";
import { requirePermission, requireUser, type UserRequirements } from "./guards";
import type { Permission } from "./permissions";

export type RouteAuthorization =
  { ok: true; profile: Profile } | { ok: false; response: NextResponse };

/**
 * `requirePermission` for route handlers: the same checks, answered with a JSON error code and
 * 401 (no session) or 403 (everything else) instead of a thrown error.
 */
export async function authorizeRoute(
  permission: Permission,
  requirements: UserRequirements = {},
): Promise<RouteAuthorization> {
  try {
    return { ok: true, profile: await requirePermission(permission, requirements) };
  } catch (failure) {
    if (failure instanceof AuthorizationError) {
      return {
        ok: false,
        response: NextResponse.json({ error: failure.code }, { status: failure.status }),
      };
    }
    throw failure;
  }
}

/** `requireUser` for route handlers, answered like `authorizeRoute`. */
export async function authorizeUserRoute(
  requirements: UserRequirements = {},
): Promise<RouteAuthorization> {
  try {
    return { ok: true, profile: await requireUser(requirements) };
  } catch (failure) {
    if (failure instanceof AuthorizationError) {
      return {
        ok: false,
        response: NextResponse.json({ error: failure.code }, { status: failure.status }),
      };
    }
    throw failure;
  }
}
