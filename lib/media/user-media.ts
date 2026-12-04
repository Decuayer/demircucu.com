import "server-only";
import { Prisma, type MediaPurpose, type Profile } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { actorOf, withAudit, type AuditActor } from "@/lib/audit/record";
import { safeFetch } from "@/lib/net/safe-fetch";
import { chargeImage, lockUserQuota, QuotaError, readLimits } from "@/lib/quota/service";
import { prepareUserImage, USER_IMAGE_TYPES } from "./user-image";
import { signalQuotaExceeded } from "@/lib/notifications/signals";

/**
 * Users' own images (G3): uploads and images taken from a URL share this path.
 *
 *   bytes -> prepareUserImage (type, 40 MP, WebP, 2000 px, no metadata)
 *   -> same content already stored for this owner? reuse it (no quota)
 *   -> store at user-content/<userId>/<sha256>.webp
 *   -> one transaction: per-user lock, quota, MediaFile (scope USER), audit record
 *
 * Files belong to their owner only: every user-facing read filters on the owner key, and
 * deduplication never crosses owners. Avatars (purpose AVATAR) do not count toward the quota.
 */

export interface UserMediaStore {
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(path: string): Promise<unknown>;
}

export const userMediaSelect = {
  id: true,
  name: true,
  path: true,
  type: true,
  size: true,
  width: true,
  height: true,
  blurDataUrl: true,
  purpose: true,
  createdAt: true,
} as const satisfies Prisma.MediaFileSelect;

export type UserMediaFile = Prisma.MediaFileGetPayload<{ select: typeof userMediaSelect }>;

export type UserMediaFailure =
  | "unsupportedType"
  | "invalidImage"
  | "tooLarge"
  | "imageTooLarge"
  | "dailyImageLimit"
  | "storageQuotaExceeded"
  | "blockedUrl"
  | "fetchFailed";

export type UserMediaResult =
  { ok: true; file: UserMediaFile; reused: boolean } | { ok: false; reason: UserMediaFailure };

export const userContentPath = (ownerId: string, contentHash: string) =>
  `user-content/${ownerId}/${contentHash}.webp`;

function cleanName(name: string): string {
  return (
    name
      .split(/[\\/]/)
      .pop()
      ?.replace(/[\u0000-\u001F\u007F<>:"|?*]/g, "")
      .trim()
      .slice(0, 200) || "image"
  );
}

export async function ingestUserImage(
  input: {
    owner: Pick<Profile, "id" | "role">;
    original: Buffer;
    name: string;
    purpose: MediaPurpose;
    source?: string;
  },
  deps: { store: UserMediaStore; actor?: AuditActor },
): Promise<UserMediaResult> {
  const limits = await readLimits(prisma);
  if (input.purpose === "CONTENT" && input.original.length > limits.maxImageBytes) {
    return { ok: false, reason: "imageTooLarge" };
  }
  const prepared = await prepareUserImage(input.original);
  if (!prepared.ok) {
    return {
      ok: false,
      reason: prepared.reason === "unsupportedType" ? "unsupportedType" : "invalidImage",
    };
  }
  const { image } = prepared;
  const ownerKey = input.owner.id;
  const existing = await prisma.mediaFile.findUnique({
    where: { ownerKey_contentHash: { ownerKey, contentHash: image.contentHash } },
    select: userMediaSelect,
  });
  if (existing) return { ok: true, file: existing, reused: true };

  const path = userContentPath(ownerKey, image.contentHash);
  await deps.store.put(path, image.bytes, "image/webp");
  try {
    const file = await withAudit(deps.actor ?? actorOf(input.owner), async (tx, audit) => {
      await lockUserQuota(tx, ownerKey);
      if (input.purpose === "CONTENT") {
        await chargeImage(tx, ownerKey, {
          originalBytes: input.original.length,
          storedBytes: image.bytes.length,
        });
      }
      const created = await tx.mediaFile.create({
        data: {
          name: cleanName(input.name),
          type: "image/webp",
          size: image.bytes.length,
          path,
          source: "UPLOAD",
          scope: "USER",
          purpose: input.purpose,
          ownerId: ownerKey,
          ownerKey,
          contentHash: image.contentHash,
          width: image.width,
          height: image.height,
          blurDataUrl: image.blurDataUrl,
          originUrl: input.source ?? null,
        },
        select: userMediaSelect,
      });
      audit({
        action: "media.uploaded",
        targetType: "media_file",
        targetId: created.id,
        metadata: {
          scope: "USER",
          purpose: input.purpose,
          size: created.size,
          sourceHost: input.source ? new URL(input.source).host : null,
        },
      });
      return created;
    });
    return { ok: true, file, reused: false };
  } catch (error) {
    if (error instanceof QuotaError) {
      await deps.store.remove(path);
      await signalQuotaExceeded(ownerKey, error.code);
      return {
        ok: false,
        reason: error.code === "dailyLimitReached" ? "dailyImageLimit" : error.code,
      };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // A concurrent upload of the same content by the same owner won; same path, keep it.
      const winner = await prisma.mediaFile.findUnique({
        where: { ownerKey_contentHash: { ownerKey, contentHash: image.contentHash } },
        select: userMediaSelect,
      });
      if (winner) return { ok: true, file: winner, reused: true };
    }
    await deps.store.remove(path);
    throw error;
  }
}

/** An image taken from a URL: downloaded through the SSRF guard, then the same path. */
export async function importUserImageFromUrl(
  input: { owner: Pick<Profile, "id" | "role">; url: string; purpose: MediaPurpose },
  deps: { store: UserMediaStore; fetch?: typeof safeFetch },
): Promise<UserMediaResult> {
  const limits = await readLimits(prisma);
  const download = await (deps.fetch ?? safeFetch)(input.url, {
    maxBytes: limits.maxImageBytes,
    allowedTypes: USER_IMAGE_TYPES,
  });
  if (!download.ok) {
    if (download.reason === "invalidUrl" || download.reason === "blockedAddress") {
      return { ok: false, reason: "blockedUrl" };
    }
    if (download.reason === "tooLarge") return { ok: false, reason: "imageTooLarge" };
    if (download.reason === "unsupportedType") return { ok: false, reason: "unsupportedType" };
    return { ok: false, reason: "fetchFailed" };
  }
  const name = new URL(download.finalUrl).pathname.split("/").pop() || "image";
  return ingestUserImage(
    {
      owner: input.owner,
      original: download.bytes,
      name,
      purpose: input.purpose,
      source: download.finalUrl,
    },
    { store: deps.store },
  );
}

/** The provider's avatar URL in Supabase user metadata (Google: `avatar_url`/`picture`). */
export function providerAvatarUrl(metadata: Record<string, unknown> | undefined): string | null {
  for (const key of ["avatar_url", "picture"]) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.startsWith("https://")) return value;
  }
  return null;
}

/**
 * Imports a social provider's avatar for a profile that has none: SSRF guard, image pipeline,
 * our storage. Not charged to the quota. Never throws: a failed import never blocks a sign-in.
 */
export async function importProviderAvatar(
  profile: Pick<Profile, "id" | "role" | "avatarPath">,
  url: string,
  deps: { store: UserMediaStore; fetch?: typeof safeFetch },
): Promise<boolean> {
  if (profile.avatarPath) return false;
  try {
    const result = await importUserImageFromUrl({ owner: profile, url, purpose: "AVATAR" }, deps);
    if (!result.ok) {
      console.warn("[media] provider avatar not imported:", result.reason);
      return false;
    }
    const updated = await prisma.profile.updateMany({
      where: { id: profile.id, avatarPath: null },
      data: { avatarPath: result.file.path },
    });
    return updated.count === 1;
  } catch (error) {
    console.error(
      "[media] provider avatar import failed:",
      error instanceof Error ? error.name : "unknown",
    );
    return false;
  }
}

/** The owner's images, newest first: the only listing a user can see. */
export function listUserImages(ownerId: string, take = 200): Promise<UserMediaFile[]> {
  return prisma.mediaFile.findMany({
    where: { ownerKey: ownerId, scope: "USER" },
    orderBy: { createdAt: "desc" },
    take,
    select: userMediaSelect,
  });
}

/** One of the owner's images by id; null for anyone else's file (no hint that it exists). */
export function findUserImage(ownerId: string, id: string): Promise<UserMediaFile | null> {
  return prisma.mediaFile.findFirst({
    where: { id, ownerKey: ownerId, scope: "USER" },
    select: userMediaSelect,
  });
}

/**
 * User images older than `days` that nothing references (no post or revision cover, avatar or
 * rich-text usage). Offered to the admin for clean-up; never deleted automatically.
 */
export async function unusedUserImages(days: number, now: Date = new Date()) {
  return prisma.mediaFile.findMany({
    where: {
      scope: "USER",
      createdAt: { lt: new Date(now.getTime() - days * 24 * 60 * 60 * 1000) },
      usages: { none: {} },
      blogPostCovers: { none: {} },
      revisionCovers: { none: {} },
      profileAvatars: { none: {} },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, path: true, size: true, ownerId: true, createdAt: true },
  });
}
