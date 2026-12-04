import "server-only";
import type { Prisma, Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { invalidate } from "@/lib/cache/tags";
import { escapeLike } from "@/lib/db/like";
import { clearMediaUsage } from "@/lib/media/usage";
import { imageQuotaUsage } from "@/lib/quota/service";
import { deleteFileFromStorage, getSupabaseAdmin } from "@/lib/supabase/storage";
import { changeUsername } from "@/lib/users/service";
import { AdminRuleError, UserNotFound } from "./errors";
import { protectAdmins } from "./guards";
import { emitEvent } from "@/lib/notifications/outbox";
import { dispatchAfterResponse } from "@/lib/notifications/dispatch";

export { UserNotFound };

/**
 * User management (G4). The permission check (`users.manage`) is in the actions; this module
 * holds the rules: admin protections, bans in the app and in Supabase Auth, role changes,
 * profile edits and account deletion with an anonymisation choice.
 */

type Tx = Prisma.TransactionClient;
type Actor = Pick<Profile, "id" | "role">;

const ROLES = ["USER", "MODERATOR", "ADMIN"] as const;

export const userListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(["active", "banned", "unverified", "onboardingIncomplete"]).optional(),
  provider: z.string().trim().max(40).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(["createdAt", "lastSignInAt", "name", "username"]).default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});
export type UserListQuery = z.input<typeof userListSchema>;

const listSelect = {
  id: true,
  email: true,
  name: true,
  username: true,
  role: true,
  avatarPath: true,
  emailVerifiedAt: true,
  lastSignInAt: true,
  authProviders: true,
  bannedAt: true,
  bannedUntil: true,
  onboardingCompletedAt: true,
  usernameConfirmedAt: true,
  createdAt: true,
} as const satisfies Prisma.ProfileSelect;

function statusWhere(status: z.output<typeof userListSchema>["status"]): Prisma.ProfileWhereInput {
  const now = new Date();
  const banned: Prisma.ProfileWhereInput = {
    bannedAt: { not: null },
    OR: [{ bannedUntil: null }, { bannedUntil: { gt: now } }],
  };
  switch (status) {
    case "banned":
      return banned;
    case "active":
      return { NOT: banned };
    case "unverified":
      return { emailVerifiedAt: null };
    case "onboardingIncomplete":
      return { OR: [{ onboardingCompletedAt: null }, { usernameConfirmedAt: null }] };
    default:
      return {};
  }
}

/** Server-side search, filters, sort and pages; the query string holds every parameter. */
export async function listUsers(input: UserListQuery) {
  const query = userListSchema.parse(input);
  const where: Prisma.ProfileWhereInput = {
    AND: [
      query.q
        ? {
            OR: (["name", "username", "email"] as const).map((field) => ({
              [field]: { contains: escapeLike(query.q ?? ""), mode: "insensitive" as const },
            })),
          }
        : {},
      query.role ? { role: query.role } : {},
      statusWhere(query.status),
      query.provider ? { authProviders: { has: query.provider } } : {},
      query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {},
    ],
  };
  const [rows, total] = await Promise.all([
    prisma.profile.findMany({
      where,
      select: listSelect,
      orderBy: [
        query.sort === "createdAt"
          ? { createdAt: query.dir }
          : { [query.sort]: { sort: query.dir, nulls: "last" as const } },
        { id: "asc" },
      ],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.profile.count({ where }),
  ]);
  return { rows, total, page: query.page, pageSize: query.pageSize };
}

/** Everything the user detail page shows, plus the audit timeline of and by the user. */
export async function getUserDetail(id: string) {
  const profile = await prisma.profile.findUnique({ where: { id } });
  if (!profile) return null;
  const [posts, comments, quota, history] = await Promise.all([
    prisma.blogPost.findMany({
      where: { authorId: id },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        slug: true,
        titleTr: true,
        titleEn: true,
        status: true,
        kind: true,
        updatedAt: true,
      },
    }),
    prisma.comment.findMany({
      where: { authorId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        content: true,
        hidden: true,
        createdAt: true,
        post: { select: { slug: true } },
      },
    }),
    prisma.$transaction((tx) => imageQuotaUsage(tx, id)),
    prisma.auditLog.findMany({
      where: { OR: [{ actorId: id }, { targetType: "user", targetId: id }] },
      orderBy: { occurredAt: "desc" },
      take: 100,
    }),
  ]);
  return { profile, posts, comments, quota, history };
}

async function lockProfile(tx: Tx, id: string): Promise<Profile> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Profile" WHERE id = ${id} FOR UPDATE`;
  if (rows.length === 0) throw new UserNotFound();
  return tx.profile.findUniqueOrThrow({ where: { id } });
}

/** Supabase Auth's ban: `ban_duration` in hours ("none" lifts it). */
async function setAuthBan(userId: string, until: Date | null | "none"): Promise<void> {
  const duration =
    until === "none"
      ? "none"
      : until === null
        ? "876000h" // permanent: a hundred years
        : `${Math.max(1, Math.ceil((until.getTime() - Date.now()) / 3_600_000))}h`;
  const { error } = await getSupabaseAdmin().auth.admin.updateUserById(userId, {
    ban_duration: duration,
  });
  if (error) {
    console.error("[admin] auth ban update failed:", error.code ?? error.status);
    throw new AdminRuleError("authProviderFailed");
  }
}

export const banSchema = z.object({
  until: z.coerce.date().nullable(),
  reason: z.string().trim().min(3).max(1000),
});

/**
 * Bans a user until a time or permanently, in the app (checked by every guard on every call)
 * and in Supabase Auth (session refreshes fail). Both or neither: a failing Auth update rolls the
 * database back.
 */
export async function banUser(admin: Actor, id: string, input: z.input<typeof banSchema>) {
  const { until, reason } = banSchema.parse(input);
  const now = new Date();
  if (until && until.getTime() <= now.getTime())
    throw new z.ZodError([
      { code: "custom", path: ["until"], message: "endBeforeStart", input: until },
    ]);
  const events: string[] = [];
  const result = await withAudit(actorOf(admin), async (tx, audit) => {
    const target = await lockProfile(tx, id);
    await protectAdmins(tx, admin, target, { kind: "ban" });
    const updated = await tx.profile.update({
      where: { id },
      data: { bannedAt: now, bannedUntil: until, banReason: reason, bannedById: admin.id },
    });
    audit({
      action: "user.banned",
      targetType: "user",
      targetId: id,
      reason,
      changes: fieldChanges({ bannedUntil: target.bannedUntil }, { bannedUntil: until }),
      metadata: { permanent: until === null },
    });
    events.push(
      await emitEvent(
        tx,
        "user.banned",
        { userId: id, permanent: until === null },
        {
          actorId: admin.id,
          targetType: "user",
          targetId: id,
        },
      ),
    );
    await setAuthBan(id, until);
    return updated;
  });
  dispatchAfterResponse(events);
  return result;
}

export async function unbanUser(admin: Actor, id: string) {
  return withAudit(actorOf(admin), async (tx, audit) => {
    const target = await lockProfile(tx, id);
    const updated = await tx.profile.update({
      where: { id },
      data: { bannedAt: null, bannedUntil: null, banReason: null, bannedById: null },
    });
    audit({ action: "user.unbanned", targetType: "user", targetId: id, reason: target.banReason });
    await setAuthBan(id, "none");
    return updated;
  });
}

export async function setUserRole(admin: Actor, id: string, roleInput: unknown) {
  const role = z.enum(ROLES).parse(roleInput);
  const events: string[] = [];
  const result = await withAudit(actorOf(admin), async (tx, audit) => {
    const target = await lockProfile(tx, id);
    if (target.role === role) return target;
    await protectAdmins(tx, admin, target, { kind: "role", to: role });
    const updated = await tx.profile.update({ where: { id }, data: { role } });
    audit({
      action: "user.role_changed",
      targetType: "user",
      targetId: id,
      changes: fieldChanges({ role: target.role }, { role }),
    });
    events.push(
      await emitEvent(
        tx,
        "user.role_changed",
        { userId: id, role },
        {
          actorId: admin.id,
          targetType: "user",
          targetId: id,
        },
      ),
    );
    return updated;
  });
  dispatchAfterResponse(events);
  return result;
}

export const adminProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  username: z.string().max(64).optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  displayNamePreference: z.enum(["FULL_NAME", "USERNAME"]).optional(),
  removeAvatar: z.boolean().optional(),
});

/** An admin edits a profile; a username change skips the cooldown and keeps reserved names apart. */
export async function adminUpdateProfile(
  admin: Actor,
  id: string,
  input: z.input<typeof adminProfileSchema>,
) {
  const data = adminProfileSchema.parse(input);
  const target = await prisma.profile.findUnique({ where: { id } });
  if (!target) throw new UserNotFound();
  if (data.username !== undefined && data.username.trim().toLowerCase() !== target.username) {
    await changeUsername(target, data.username, actorOf(admin), { bypassCooldown: true });
  }
  return withAudit(actorOf(admin), async (tx, audit) => {
    const before = await lockProfile(tx, id);
    const updated = await tx.profile.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.bio !== undefined ? { bio: data.bio } : {}),
        ...(data.displayNamePreference
          ? { displayNamePreference: data.displayNamePreference }
          : {}),
        ...(data.removeAvatar ? { avatarPath: null } : {}),
      },
    });
    const changes = fieldChanges(before, updated, [
      "name",
      "bio",
      "displayNamePreference",
      "avatarPath",
    ]);
    if (changes)
      audit({ action: "user.profile_updated", targetType: "user", targetId: id, changes });
    return updated;
  });
}

export const deletionSchema = z.object({
  /** Keep the user's published posts as "deleted user" (anonymise) or remove them. */
  posts: z.enum(["anonymize", "remove"]),
});

/**
 * Deletes an account (by an admin or by the user themselves). In one transaction: the user's
 * posts are kept without an author or removed, images nothing kept needs are deleted, and the
 * record is written. Then the Supabase user is deleted, which deletes the profile (and with it
 * comments, likes and preferences). The Auth call runs after the commit: the auth trigger deletes
 * the profile on its own connection and would otherwise wait for this transaction's locks.
 */
export async function deleteAccount(
  actor: Actor,
  id: string,
  input: z.input<typeof deletionSchema>,
) {
  const { posts: mode } = deletionSchema.parse(input);
  const removedFiles: string[] = [];
  const publishedSlugs: string[] = [];
  await withAudit(actorOf(actor), async (tx, audit) => {
    const target = await lockProfile(tx, id);
    await protectAdmins(tx, actor, target, { kind: "delete" });
    const own = await tx.blogPost.findMany({
      where: { authorId: id },
      select: { id: true, slug: true, status: true },
    });
    publishedSlugs.push(
      ...own.filter((post) => post.status === "PUBLISHED").map((post) => post.slug),
    );
    if (mode === "remove") {
      for (const post of own) {
        await clearMediaUsage(tx, "BLOG_POST", post.id);
        const revisions = await tx.blogPostRevision.findMany({
          where: { postId: post.id },
          select: { id: true },
        });
        for (const revision of revisions)
          await clearMediaUsage(tx, "BLOG_POST_REVISION", revision.id);
      }
      await tx.blogPost.deleteMany({ where: { authorId: id } });
    } else {
      // Unfinished work of a deleted author has no use; published posts stay without an author.
      const unpublished = own.filter(
        (post) => post.status !== "PUBLISHED" && post.status !== "ARCHIVED",
      );
      for (const post of unpublished) await clearMediaUsage(tx, "BLOG_POST", post.id);
      await tx.blogPost.deleteMany({ where: { id: { in: unpublished.map((post) => post.id) } } });
      await tx.blogPostRevision.updateMany({
        where: { authorId: id, status: { in: ["DRAFT", "PENDING_REVIEW", "CHANGES_REQUESTED"] } },
        data: { status: "SUPERSEDED" },
      });
    }
    // The user's images that nothing (still) references go; the others stay with the posts.
    await tx.profile.update({ where: { id }, data: { avatarPath: null } });
    const unused = await tx.mediaFile.findMany({
      where: {
        ownerKey: id,
        scope: "USER",
        usages: { none: {} },
        blogPostCovers: { none: {} },
        revisionCovers: { none: {} },
        profileAvatars: { none: {} },
      },
      select: { id: true, path: true },
    });
    await tx.mediaFile.deleteMany({ where: { id: { in: unused.map((file) => file.id) } } });
    removedFiles.push(...unused.map((file) => file.path));
    audit({
      action: "user.deleted",
      targetType: "user",
      targetId: id,
      metadata: { posts: mode, byOwner: actor.id === id, removedFiles: unused.length },
    });
  });

  for (const path of removedFiles) await deleteFileFromStorage(path);
  const { error } = await getSupabaseAdmin().auth.admin.deleteUser(id);
  if (error) {
    console.error("[admin] auth user deletion failed:", error.code ?? error.status);
    throw new AdminRuleError("authProviderFailed");
  }
  // The auth trigger deleted the profile on Supabase; plain databases (tests) have no trigger.
  await prisma.profile.deleteMany({ where: { id } });
  for (const slug of publishedSlugs) invalidate({ entity: "post", slug });
}
