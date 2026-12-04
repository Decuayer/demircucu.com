/**
 * Community phase 2c: users' images. Quotas under concurrency, per-owner deduplication, media
 * isolation (a user never sees or takes the admin's or another user's files), URL imports through
 * the SSRF guard, provider avatars and the admin clean-up. Storage is an in-memory bucket.
 */
import { auth, storageObjects } from "../helpers/action-mocks";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";
import type { SafeFetchResult } from "@/lib/net/safe-fetch";

const userMedia = await import("@/lib/media/user-media");
const mediaRoute = await import("@/app/api/me/media/route");
const signRoute = await import("@/app/api/me/media/sign/route");
const importRoute = await import("@/app/api/me/media/import/route");
const mediaActions = await import("@/app/actions/media");

const OTHER_ID = "00000000-0000-4000-8000-000000000003";
const store = {
  put: async (path: string, bytes: Uint8Array) => void storageObjects.set(path, bytes),
  remove: async (path: string) => storageObjects.delete(path),
};

/** A distinct small PNG per seed value. */
const png = (seedValue: number, size = 64) =>
  sharp({
    create: {
      width: size,
      height: size,
      channels: 3,
      background: { r: seedValue % 256, g: (seedValue * 7) % 256, b: (seedValue * 13) % 256 },
    },
  })
    .png()
    .toBuffer();

const owner = async (id = SEED_USER_ID) => prisma.profile.findUniqueOrThrow({ where: { id } });
const asUser = async (id = SEED_USER_ID) => {
  auth.current = await owner(id);
};
const sameOrigin = {
  origin: "https://site.test",
  host: "site.test",
  "content-type": "application/json",
};
const post = (url: string, body: unknown) =>
  new NextRequest(`https://site.test${url}`, {
    method: "POST",
    headers: sameOrigin,
    body: JSON.stringify(body),
  });

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
  storageObjects.clear();
  auth.current = null;
  await prisma.profile.create({
    data: {
      id: OTHER_ID,
      email: "other@example.test",
      name: "Other",
      username: "other.user",
      usernameConfirmedAt: new Date(),
      onboardingCompletedAt: new Date(),
      emailVerifiedAt: new Date(),
    },
  });
});

describe("quotas", () => {
  it("never lets concurrent uploads pass the daily image limit", async () => {
    await prisma.platformSettings.update({ where: { id: "main" }, data: { dailyImageCount: 4 } });
    const user = await owner();
    const images = await Promise.all(Array.from({ length: 10 }, (_, i) => png(i + 1)));
    const results = await Promise.all(
      images.map((original, i) =>
        userMedia.ingestUserImage(
          { owner: user, original, name: `${i}.png`, purpose: "CONTENT" },
          { store },
        ),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(4);
    expect(results.filter((r) => !r.ok && r.reason === "dailyImageLimit")).toHaveLength(6);
    expect(await prisma.mediaFile.count({ where: { ownerKey: SEED_USER_ID } })).toBe(4);
    // Refused uploads leave nothing behind in storage.
    expect(
      [...storageObjects.keys()].filter((key) => key.startsWith("user-content/")),
    ).toHaveLength(4);
    const [counter] = await prisma.usageCounter.findMany({ where: { metric: "IMAGES_UPLOADED" } });
    expect(counter?.value).toBe(BigInt(4));
  });

  it("enforces the per-file size and the total storage quota", async () => {
    const user = await owner();
    await prisma.platformSettings.update({ where: { id: "main" }, data: { maxImageBytes: 100 } });
    expect(
      await userMedia.ingestUserImage(
        { owner: user, original: await png(1, 200), name: "a", purpose: "CONTENT" },
        { store },
      ),
    ).toEqual({ ok: false, reason: "imageTooLarge" });

    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { maxImageBytes: 5 * 1024 * 1024, storageQuotaBytes: BigInt(1) },
    });
    expect(
      await userMedia.ingestUserImage(
        { owner: user, original: await png(2), name: "b", purpose: "CONTENT" },
        { store },
      ),
    ).toEqual({ ok: false, reason: "storageQuotaExceeded" });
  });

  it("does not charge avatars", async () => {
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { dailyImageCount: 1, storageQuotaBytes: BigInt(1) },
    });
    const user = await owner();
    const result = await userMedia.ingestUserImage(
      { owner: user, original: await png(3), name: "me", purpose: "AVATAR" },
      { store },
    );
    expect(result).toMatchObject({ ok: true, file: { purpose: "AVATAR" } });
    expect(await prisma.usageCounter.count()).toBe(0);
  });
});

describe("isolation", () => {
  it("never hands the admin's file to a user who uploads the same bytes", async () => {
    const bytes = await png(42);
    const hash = createHash("sha256").update(bytes).digest("hex");
    await prisma.mediaFile.create({
      data: {
        name: "admin.png",
        type: "image/png",
        size: 1,
        path: `media-library/${hash}.png`,
        contentHash: hash,
      },
    });
    const result = await userMedia.ingestUserImage(
      { owner: await owner(), original: bytes, name: "mine.png", purpose: "CONTENT" },
      { store },
    );
    expect(result).toMatchObject({ ok: true, reused: false });
    expect(result.ok && result.file.path).toBe(`user-content/${SEED_USER_ID}/${hash}.webp`);
    expect(await prisma.mediaFile.count({ where: { contentHash: hash } })).toBe(2);
  });

  it("reuses a user's own identical upload without charging again", async () => {
    const user = await owner();
    const bytes = await png(7);
    const first = await userMedia.ingestUserImage(
      { owner: user, original: bytes, name: "x", purpose: "CONTENT" },
      { store },
    );
    const second = await userMedia.ingestUserImage(
      { owner: user, original: bytes, name: "x", purpose: "CONTENT" },
      { store },
    );
    expect(second).toMatchObject({ ok: true, reused: true });
    expect(first.ok && second.ok && second.file.id).toBe(first.ok && first.file.id);
    const [counter] = await prisma.usageCounter.findMany({ where: { metric: "IMAGES_UPLOADED" } });
    expect(counter?.value).toBe(BigInt(1));
  });

  it("lists only the user's own files, never the admin library or other users", async () => {
    await prisma.mediaFile.create({
      data: { name: "admin.png", type: "image/png", size: 1, path: "media-library/admin.png" },
    });
    await userMedia.ingestUserImage(
      { owner: await owner(OTHER_ID), original: await png(8), name: "o", purpose: "CONTENT" },
      { store },
    );
    const mine = await userMedia.ingestUserImage(
      { owner: await owner(), original: await png(9), name: "m", purpose: "CONTENT" },
      { store },
    );

    await asUser();
    const response = await mediaRoute.GET(new NextRequest("https://site.test/api/me/media"));
    const body = await response.json();
    expect(body.images.map((file: { id: string }) => file.id)).toEqual([mine.ok && mine.file.id]);
    expect(body.quota).toMatchObject({ imagesToday: 1 });

    // By id: another user's file and an admin file look exactly like a missing one.
    const others = await prisma.mediaFile.findMany({ where: { NOT: { ownerKey: SEED_USER_ID } } });
    for (const file of others)
      expect(await userMedia.findUserImage(SEED_USER_ID, file.id)).toBeNull();
  });

  it("keeps users' files out of the admin editor's picker but shows them in the admin library", async () => {
    await userMedia.ingestUserImage(
      { owner: await owner(), original: await png(10), name: "u", purpose: "CONTENT" },
      { store },
    );
    await asUser(SEED_ADMIN_ID);
    const picker = await mediaActions.listLibraryImages();
    expect(picker).toMatchObject({ success: true, images: [] });
    const adminData = await import("@/lib/data/admin");
    expect(
      await adminData.adminListMediaFiles({ scope: "USER", ownerId: SEED_USER_ID }),
    ).toHaveLength(1);
    expect(await adminData.adminListMediaFiles({ scope: "ADMIN" })).toHaveLength(0);
  });

  it("refuses the user media endpoints to other users' uploads, admin paths and non-members", async () => {
    // Not signed in.
    expect((await mediaRoute.GET(new NextRequest("https://site.test/api/me/media"))).status).toBe(
      401,
    );

    await asUser();
    const signed = await (
      await signRoute.POST(post("/api/me/media/sign", { size: 1000, type: "image/png" }))
    ).json();
    expect(signed.path).toMatch(new RegExp(`^incoming/${SEED_USER_ID}\\.`));

    // Another user's incoming object.
    await asUser(OTHER_ID);
    expect(
      (await mediaRoute.POST(post("/api/me/media", { path: signed.path, name: "x" }))).status,
    ).toBe(400);
    // An admin-style incoming path.
    expect(
      (
        await mediaRoute.POST(
          post("/api/me/media", {
            path: "incoming/0b0f8f5e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
            name: "x",
          }),
        )
      ).status,
    ).toBe(400);

    // Cross-site request.
    const crossSite = new NextRequest("https://site.test/api/me/media/sign", {
      method: "POST",
      headers: { ...sameOrigin, origin: "https://evil.test" },
      body: JSON.stringify({ size: 10, type: "image/png" }),
    });
    expect((await signRoute.POST(crossSite)).status).toBe(403);

    // SVG and oversized declarations are refused at signing.
    expect(
      (await signRoute.POST(post("/api/me/media/sign", { size: 10, type: "image/svg+xml" })))
        .status,
    ).toBe(400);
    expect(
      (
        await signRoute.POST(
          post("/api/me/media/sign", { size: 6 * 1024 * 1024, type: "image/png" }),
        )
      ).status,
    ).toBe(413);
  });

  it("requires a confirmed, onboarded and not banned user", async () => {
    auth.current = await prisma.profile.update({
      where: { id: SEED_USER_ID },
      data: { emailVerifiedAt: null },
    });
    expect(
      (await signRoute.POST(post("/api/me/media/sign", { size: 10, type: "image/png" }))).status,
    ).toBe(403);
    auth.current = await prisma.profile.update({
      where: { id: SEED_USER_ID },
      data: { emailVerifiedAt: new Date(), bannedAt: new Date(), banReason: "spam" },
    });
    expect(
      await (
        await signRoute.POST(post("/api/me/media/sign", { size: 10, type: "image/png" }))
      ).json(),
    ).toEqual({
      error: "banned",
    });
  });

  it("completes a signed upload end to end and removes the incoming object", async () => {
    await asUser();
    const signed = await (
      await signRoute.POST(post("/api/me/media/sign", { size: 1000, type: "image/png" }))
    ).json();
    storageObjects.set(signed.path, await png(11));
    const response = await mediaRoute.POST(
      post("/api/me/media", { path: signed.path, name: "photo.png" }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.file).toMatchObject({ type: "image/webp", name: "photo.png" });
    expect(storageObjects.has(signed.path)).toBe(false);
    expect(storageObjects.has(body.file.path)).toBe(true);
    expect(
      await prisma.auditLog.count({ where: { action: "media.uploaded", actorId: SEED_USER_ID } }),
    ).toBe(1);
  });
});

describe("URL imports and provider avatars", () => {
  const fetched =
    (bytes: Buffer): (() => Promise<SafeFetchResult>) =>
    async () => ({
      ok: true,
      bytes,
      contentType: "image/png",
      finalUrl: "https://cdn.example.com/pics/cat.png",
    });

  it("stores an image taken from a URL like an upload", async () => {
    const result = await userMedia.importUserImageFromUrl(
      { owner: await owner(), url: "https://cdn.example.com/pics/cat.png", purpose: "CONTENT" },
      { store, fetch: fetched(await png(12)) },
    );
    expect(result).toMatchObject({ ok: true, file: { name: "cat.png", type: "image/webp" } });
    const row = await prisma.mediaFile.findFirstOrThrow({ where: { ownerKey: SEED_USER_ID } });
    expect(row.originUrl).toBe("https://cdn.example.com/pics/cat.png");
  });

  it("refuses internal addresses through the real guard", async () => {
    await asUser();
    for (const url of [
      "https://127.0.0.1/a.png",
      "https://169.254.169.254/latest",
      "http://example.com/a.png",
    ]) {
      const response = await importRoute.POST(post("/api/me/media/import", { url }));
      expect(await response.json()).toEqual({ error: "blockedUrl" });
    }
  });

  it("imports a provider avatar once, without the quota, and never replaces one", async () => {
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { dailyImageCount: 1, storageQuotaBytes: BigInt(1) },
    });
    const profile = await owner();
    expect(
      await userMedia.importProviderAvatar(profile, "https://lh3.googleusercontent.com/a/x", {
        store,
        fetch: fetched(await png(13)),
      }),
    ).toBe(true);
    const updated = await owner();
    expect(updated.avatarPath).toMatch(new RegExp(`^user-content/${SEED_USER_ID}/`));
    expect(
      await userMedia.importProviderAvatar(updated, "https://x.test/y", {
        store,
        fetch: fetched(await png(14)),
      }),
    ).toBe(false);

    const failing = async (): Promise<SafeFetchResult> => ({ ok: false, reason: "network" });
    const other = await owner(OTHER_ID);
    expect(
      await userMedia.importProviderAvatar(other, "https://x.test/z", { store, fetch: failing }),
    ).toBe(false);
  });

  it("reads the avatar URL from the provider's metadata, https only", () => {
    expect(userMedia.providerAvatarUrl({ avatar_url: "https://a.test/1.png" })).toBe(
      "https://a.test/1.png",
    );
    expect(userMedia.providerAvatarUrl({ picture: "https://a.test/2.png" })).toBe(
      "https://a.test/2.png",
    );
    expect(userMedia.providerAvatarUrl({ avatar_url: "http://a.test/1.png" })).toBeNull();
    expect(userMedia.providerAvatarUrl(undefined)).toBeNull();
  });
});

describe("admin clean-up of unused user images", () => {
  it("deletes only old, unreferenced images the admin confirmed, and records each", async () => {
    const user = await owner();
    const old = await userMedia.ingestUserImage(
      { owner: user, original: await png(20), name: "old", purpose: "CONTENT" },
      { store },
    );
    const avatar = await userMedia.ingestUserImage(
      { owner: user, original: await png(21), name: "av", purpose: "AVATAR" },
      { store },
    );
    const fresh = await userMedia.ingestUserImage(
      { owner: user, original: await png(22), name: "new", purpose: "CONTENT" },
      { store },
    );
    if (!old.ok || !avatar.ok || !fresh.ok) throw new Error("setup failed");
    const longAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    await prisma.mediaFile.updateMany({
      where: { id: { in: [old.file.id, avatar.file.id] } },
      data: { createdAt: longAgo },
    });
    await prisma.profile.update({
      where: { id: SEED_USER_ID },
      data: { avatarPath: avatar.file.path },
    });

    expect((await userMedia.unusedUserImages(30)).map((f) => f.id)).toEqual([old.file.id]);

    await asUser();
    expect(await mediaActions.deleteUnusedUserImages({ ids: [old.file.id] })).toEqual({
      error: "forbidden",
    });
    await asUser(SEED_ADMIN_ID);
    expect(
      await mediaActions.deleteUnusedUserImages({
        ids: [old.file.id, avatar.file.id, fresh.file.id],
      }),
    ).toEqual({ success: true, deleted: 1 });
    expect(await prisma.mediaFile.findUnique({ where: { id: old.file.id } })).toBeNull();
    expect(storageObjects.has(old.file.path)).toBe(false);
    expect(await prisma.auditLog.count({ where: { action: "media.user_unused_deleted" } })).toBe(1);
  });
});

describe("remaining quota and endpoint paths", () => {
  it("enforces the daily byte limit and daily submission counters, with default limits", async () => {
    const quota = await import("@/lib/quota/service");
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { dailyImageBytes: BigInt(10) },
    });
    expect(
      await userMedia.ingestUserImage(
        { owner: await owner(), original: await png(30), name: "a", purpose: "CONTENT" },
        { store },
      ),
    ).toEqual({ ok: false, reason: "dailyImageLimit" });

    await prisma.$transaction(async (tx) => {
      await quota.lockUserQuota(tx, SEED_USER_ID);
      await quota.chargeDaily(tx, SEED_USER_ID, "POSTS_SUBMITTED", 2);
      await quota.chargeDaily(tx, SEED_USER_ID, "POSTS_SUBMITTED", 2);
    });
    await expect(
      prisma.$transaction((tx) => quota.chargeDaily(tx, SEED_USER_ID, "POSTS_SUBMITTED", 2)),
    ).rejects.toMatchObject({ code: "dailyLimitReached" });

    await prisma.platformSettings.deleteMany();
    expect(await quota.readLimits(prisma)).toMatchObject({
      dailyImageCount: 30,
      maxImageBytes: 5 * 1024 * 1024,
    });
  });

  it("maps download failures of URL imports to user-facing codes", async () => {
    const user = await owner();
    const failing =
      (reason: "tooLarge" | "unsupportedType" | "timeout" | "httpError") =>
      async (): Promise<SafeFetchResult> => ({ ok: false, reason });
    const attempt = (reason: "tooLarge" | "unsupportedType" | "timeout" | "httpError") =>
      userMedia.importUserImageFromUrl(
        { owner: user, url: "https://cdn.example.com/x.png", purpose: "CONTENT" },
        { store, fetch: failing(reason) },
      );
    expect(await attempt("tooLarge")).toEqual({ ok: false, reason: "imageTooLarge" });
    expect(await attempt("unsupportedType")).toEqual({ ok: false, reason: "unsupportedType" });
    expect(await attempt("timeout")).toEqual({ ok: false, reason: "fetchFailed" });
    expect(await attempt("httpError")).toEqual({ ok: false, reason: "fetchFailed" });
  });

  it("answers missing, oversized and non-image uploads and bad bodies with codes", async () => {
    await asUser();
    const sign = async () =>
      (
        await (
          await signRoute.POST(post("/api/me/media/sign", { size: 1000, type: "image/png" }))
        ).json()
      ).path as string;

    const missing = await sign();
    expect(
      (await mediaRoute.POST(post("/api/me/media", { path: missing, name: "x" }))).status,
    ).toBe(400);

    // An object larger than the limit (put there directly, past the signing precheck).
    const bigPath = `incoming/${SEED_USER_ID}.0b0f8f5e-1c2d-4e5f-8a9b-0c1d2e3f4a5b`;
    storageObjects.set(bigPath, await png(31, 128));
    await prisma.platformSettings.update({ where: { id: "main" }, data: { maxImageBytes: 50 } });
    expect(
      await (await mediaRoute.POST(post("/api/me/media", { path: bigPath, name: "x" }))).json(),
    ).toEqual({
      error: "imageTooLarge",
    });
    await prisma.platformSettings.update({
      where: { id: "main" },
      data: { maxImageBytes: 5 * 1024 * 1024 },
    });

    const text = await sign();
    storageObjects.set(text, Buffer.from("not an image at all"));
    expect((await mediaRoute.POST(post("/api/me/media", { path: text, name: "x" }))).status).toBe(
      415,
    );

    expect((await importRoute.POST(post("/api/me/media/import", { link: "x" }))).status).toBe(400);
    expect(
      (await signRoute.POST(post("/api/me/media/sign", { size: -1, type: "image/png" }))).status,
    ).toBe(400);
    auth.current = null;
    expect(
      (await importRoute.POST(post("/api/me/media/import", { url: "https://a.test/x.png" })))
        .status,
    ).toBe(401);
  });
});
