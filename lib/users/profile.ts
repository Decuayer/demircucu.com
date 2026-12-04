import "server-only";
import type { Profile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit } from "@/lib/audit/record";
import { fieldChanges } from "@/lib/audit/redact";
import { invalidate } from "@/lib/cache/tags";
import { requiredText } from "@/lib/validation/common";
import { isEventType } from "@/lib/notifications/catalog";

/**
 * The signed-in user's own profile (G10): details, avatar and the one notification choice users
 * have. Usernames: lib/users/service.ts.
 */

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export const profileDetailsSchema = z.object({
  name: requiredText(80),
  displayNamePreference: z.enum(["FULL_NAME", "USERNAME"]),
  bio: z
    .string()
    .max(500, { error: "bioTooLong" })
    .transform((value) => value.replace(CONTROL_CHARACTERS, "").trim()),
});

/**
 * Comments are cached per post with their author's public name: a change of name or display
 * preference refreshes the posts the user commented on.
 */
async function refreshCommentCaches(userId: string): Promise<void> {
  const posts = await prisma.comment.findMany({
    where: { authorId: userId },
    select: { postId: true },
    distinct: ["postId"],
  });
  if (posts.length > 0) {
    invalidate(
      ...posts.map((post) => ({ entity: "postInteractions" as const, postId: post.postId })),
    );
  }
}

export async function updateProfileDetails(user: Profile, input: unknown): Promise<Profile> {
  const data = profileDetailsSchema.parse(input);
  const updated = await withAudit(actorOf(user), async (tx, audit) => {
    const next = await tx.profile.update({
      where: { id: user.id },
      data: {
        name: data.name,
        displayNamePreference: data.displayNamePreference,
        bio: data.bio || null,
      },
    });
    audit({
      action: "user.profile_updated",
      targetType: "user",
      targetId: user.id,
      changes: fieldChanges(user, next, ["name", "displayNamePreference", "bio"]),
    });
    return next;
  });
  if (user.name !== updated.name || user.displayNamePreference !== updated.displayNamePreference) {
    await refreshCommentCaches(user.id);
  }
  return updated;
}

/** Uses one of the user's own avatar images (uploaded with purpose AVATAR). */
export async function setAvatar(user: Profile, mediaId: string): Promise<string | null> {
  const file = await prisma.mediaFile.findFirst({
    where: { id: mediaId, scope: "USER", ownerKey: user.id, purpose: "AVATAR" },
    select: { path: true },
  });
  if (!file) return null;
  await withAudit(actorOf(user), async (tx, audit) => {
    await tx.profile.update({ where: { id: user.id }, data: { avatarPath: file.path } });
    audit({
      action: "user.profile_updated",
      targetType: "user",
      targetId: user.id,
      changes: fieldChanges({ avatarPath: user.avatarPath }, { avatarPath: file.path }),
    });
  });
  return file.path;
}

/** The previous image stays in the user's library until the unused-image cleanup removes it. */
export async function removeAvatar(user: Profile): Promise<void> {
  if (!user.avatarPath) return;
  await withAudit(actorOf(user), async (tx, audit) => {
    await tx.profile.update({ where: { id: user.id }, data: { avatarPath: null } });
    audit({
      action: "user.profile_updated",
      targetType: "user",
      targetId: user.id,
      changes: fieldChanges({ avatarPath: user.avatarPath }, { avatarPath: null }),
    });
  });
}

const STATUS_EMAILS = "blog.author_status_changed";

/** Whether the author gets e-mails about their posts' review decisions (default: yes). */
export async function blogStatusEmailsEnabled(userId: string): Promise<boolean> {
  if (!isEventType(STATUS_EMAILS)) return true;
  const row = await prisma.notificationPreference.findUnique({
    where: { userId_eventType_channel: { userId, eventType: STATUS_EMAILS, channel: "EMAIL" } },
    select: { enabled: true },
  });
  return row?.enabled ?? true;
}

const DAY_MS = 86_400_000;

/** The username change cooldown of a user: its length and, while it runs, when it ends. */
export async function usernameCooldown(
  user: Pick<Profile, "usernameChangedAt">,
  now: Date = new Date(),
): Promise<{ cooldownDays: number; availableFrom: Date | null }> {
  const settings = await prisma.platformSettings.findUnique({
    where: { id: "main" },
    select: { usernameCooldownDays: true },
  });
  const cooldownDays = settings?.usernameCooldownDays ?? 30;
  const until = user.usernameChangedAt
    ? new Date(user.usernameChangedAt.getTime() + cooldownDays * DAY_MS)
    : null;
  return { cooldownDays, availableFrom: until && until > now ? until : null };
}

/** The editor tour was finished or skipped; it opens again only from the help button. */
export async function markEditorTourDone(userId: string): Promise<void> {
  await prisma.profile.updateMany({
    where: { id: userId, editorTourCompletedAt: null },
    data: { editorTourCompletedAt: new Date() },
  });
}
