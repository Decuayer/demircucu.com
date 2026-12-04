import "server-only";
import type { PlatformSettings, Prisma, UsageMetric } from "@prisma/client";
import { QuotaError } from "./errors";

/**
 * Community quotas (G3). Every check runs inside the caller's transaction after
 * `lockUserQuota`: a per-user advisory lock serialises one user's concurrent requests, so the
 * count and the write cannot race (two parallel uploads cannot both take the last free slot).
 * Daily counters use the Europe/Istanbul day, computed by the database; they only go up.
 */

export { QuotaError, type QuotaFailure } from "./errors";

type Tx = Prisma.TransactionClient;

export async function lockUserQuota(tx: Tx, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`quota:${userId}`}))`;
}

export type Limits = Pick<
  PlatformSettings,
  | "dailyPostSubmissions"
  | "maxPendingItems"
  | "dailyRevisionSubmissions"
  | "maxImagesPerPost"
  | "maxImageBytes"
  | "dailyImageCount"
  | "dailyImageBytes"
  | "storageQuotaBytes"
>;

/** The limits row; the approved defaults if the row is missing. */
export async function readLimits(db: Pick<Tx, "platformSettings">): Promise<Limits> {
  const row = await db.platformSettings.findUnique({ where: { id: "main" } });
  return (
    row ?? {
      dailyPostSubmissions: 3,
      maxPendingItems: 5,
      dailyRevisionSubmissions: 10,
      maxImagesPerPost: 15,
      maxImageBytes: 5 * 1024 * 1024,
      dailyImageCount: 30,
      dailyImageBytes: BigInt(50 * 1024 * 1024),
      storageQuotaBytes: BigInt(200 * 1024 * 1024),
    }
  );
}

/** Today's value of a counter (Europe/Istanbul day). */
export async function todayCount(tx: Tx, userId: string, metric: UsageMetric): Promise<bigint> {
  const rows = await tx.$queryRaw<{ value: bigint }[]>`
    SELECT value FROM "UsageCounter"
    WHERE "userId" = ${userId} AND metric = ${metric}::"UsageMetric"
      AND day = ((now() AT TIME ZONE 'Europe/Istanbul'))::date`;
  return rows[0]?.value ?? BigInt(0);
}

async function addToday(
  tx: Tx,
  userId: string,
  metric: UsageMetric,
  amount: bigint,
): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "UsageCounter" ("userId", metric, value) VALUES (${userId}, ${metric}::"UsageMetric", ${amount})
    ON CONFLICT ("userId", metric, day) DO UPDATE SET value = "UsageCounter".value + EXCLUDED.value`;
}

/** Bytes of the user's own content images (avatars do not count). */
export async function storedBytes(tx: Pick<Tx, "mediaFile">, userId: string): Promise<bigint> {
  const sum = await tx.mediaFile.aggregate({
    where: { ownerKey: userId, scope: "USER", purpose: "CONTENT" },
    _sum: { size: true },
  });
  return BigInt(sum._sum.size ?? 0);
}

/**
 * Charges one stored image: the original's size against the per-file limit, the stored size
 * against the daily and total limits. Call after `lockUserQuota`, before creating the row.
 */
export async function chargeImage(
  tx: Tx,
  userId: string,
  sizes: { originalBytes: number; storedBytes: number },
): Promise<void> {
  const limits = await readLimits(tx);
  if (sizes.originalBytes > limits.maxImageBytes) throw new QuotaError("imageTooLarge");
  const stored = BigInt(sizes.storedBytes);
  const [count, bytesToday, total] = await Promise.all([
    todayCount(tx, userId, "IMAGES_UPLOADED"),
    todayCount(tx, userId, "IMAGE_BYTES_UPLOADED"),
    storedBytes(tx, userId),
  ]);
  if (count + BigInt(1) > BigInt(limits.dailyImageCount)) throw new QuotaError("dailyImageLimit");
  if (bytesToday + stored > limits.dailyImageBytes) throw new QuotaError("dailyImageLimit");
  if (total + stored > limits.storageQuotaBytes) throw new QuotaError("storageQuotaExceeded");
  await addToday(tx, userId, "IMAGES_UPLOADED", BigInt(1));
  await addToday(tx, userId, "IMAGE_BYTES_UPLOADED", stored);
}

/** Charges one unit of a daily metric (post or revision submissions) against `limit`. */
export async function chargeDaily(
  tx: Tx,
  userId: string,
  metric: "POSTS_SUBMITTED" | "REVISIONS_SUBMITTED",
  limit: number,
): Promise<void> {
  if ((await todayCount(tx, userId, metric)) + BigInt(1) > BigInt(limit)) {
    throw new QuotaError("dailyLimitReached");
  }
  await addToday(tx, userId, metric, BigInt(1));
}

export interface ImageQuotaUsage {
  imagesToday: number;
  bytesToday: number;
  storedBytes: number;
  limits: {
    dailyImageCount: number;
    dailyImageBytes: number;
    storageQuotaBytes: number;
    maxImageBytes: number;
  };
}

/** Usage for the quota indicator ("My posts", the image picker). */
export async function imageQuotaUsage(tx: Tx, userId: string): Promise<ImageQuotaUsage> {
  const [limits, images, bytes, stored] = await Promise.all([
    readLimits(tx),
    todayCount(tx, userId, "IMAGES_UPLOADED"),
    todayCount(tx, userId, "IMAGE_BYTES_UPLOADED"),
    storedBytes(tx, userId),
  ]);
  return {
    imagesToday: Number(images),
    bytesToday: Number(bytes),
    storedBytes: Number(stored),
    limits: {
      dailyImageCount: limits.dailyImageCount,
      dailyImageBytes: Number(limits.dailyImageBytes),
      storageQuotaBytes: Number(limits.storageQuotaBytes),
      maxImageBytes: limits.maxImageBytes,
    },
  };
}
