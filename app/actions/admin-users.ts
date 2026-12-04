"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { fail, ok, toActionFailure, type ActionResult } from "@/lib/actions/result";
import * as users from "@/lib/admin/users";
import * as moderation from "@/lib/admin/moderation";

/** User management (`users.manage`, ADMIN only): thin actions over lib/admin/users.ts. */
const userId = z.string().min(1).max(64);

export async function banUser(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    const admin = await requirePermission("users.manage");
    await users.banUser(admin, userId.parse(id), users.banSchema.parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "banUser");
  }
}

export async function unbanUser(id: unknown): Promise<ActionResult> {
  try {
    await users.unbanUser(await requirePermission("users.manage"), userId.parse(id));
    return ok();
  } catch (error) {
    return toActionFailure(error, "unbanUser");
  }
}

export async function setUserRole(id: unknown, role: unknown): Promise<ActionResult> {
  try {
    await users.setUserRole(await requirePermission("users.manage"), userId.parse(id), role);
    return ok();
  } catch (error) {
    return toActionFailure(error, "setUserRole");
  }
}

export async function updateUserProfile(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    const admin = await requirePermission("users.manage");
    await users.adminUpdateProfile(admin, userId.parse(id), users.adminProfileSchema.parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "updateUserProfile");
  }
}

export async function deleteUserAccount(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    const admin = await requirePermission("users.manage");
    await users.deleteAccount(admin, userId.parse(id), users.deletionSchema.parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteUserAccount");
  }
}

/** A user deletes their own account; a banned user too (leaving is always possible). */
export async function deleteOwnAccount(input: unknown): Promise<ActionResult> {
  try {
    const user = await getCurrentUser();
    if (!user) return fail("unauthenticated");
    await users.deleteAccount(user, user.id, users.deletionSchema.parse(input));
    return ok();
  } catch (error) {
    return toActionFailure(error, "deleteOwnAccount");
  }
}

export async function bulkModerateComments(
  action: unknown,
  input: unknown,
): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requirePermission("comments.moderate");
    const count = await moderation.bulkComments(
      actor,
      z.enum(["hide", "show", "delete"]).parse(action),
      moderation.bulkSchema.parse(input),
    );
    return ok({ count });
  } catch (error) {
    return toActionFailure(error, "bulkModerateComments");
  }
}

export async function bulkManageMessages(
  action: unknown,
  input: unknown,
): Promise<ActionResult<{ count: number }>> {
  try {
    const actor = await requirePermission("messages.manage");
    const count = await moderation.bulkMessages(
      actor,
      z.enum(["markRead", "markUnread", "archive", "unarchive", "delete"]).parse(action),
      moderation.bulkSchema.parse(input),
    );
    return ok({ count });
  } catch (error) {
    return toActionFailure(error, "bulkManageMessages");
  }
}
