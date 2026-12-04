/**
 * Community phase 1: the database rules of the new schema (CHECK constraints, triggers, defaults)
 * and the rule that every public blog read filters on `status`, not the legacy `published` flag.
 */
import "../helpers/action-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { seed, SEED_ADMIN_ID, SEED_USER_ID } from "@/prisma/seed";
import { resetDatabase } from "../helpers/db";

const posts = await import("@/lib/data/posts");
const home = await import("@/lib/data/home");
const skills = await import("@/lib/data/skills");
const interactions = await import("@/lib/data/interactions");

/** Postgres error of a raw statement, as text, or null when it succeeded. */
async function sqlError(sql: string): Promise<string | null> {
  try {
    await prisma.$executeRawUnsafe(sql);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const bilingual = {
  titleTr: "Başlık",
  titleEn: "Title",
  excerptTr: "Özet",
  excerptEn: "Excerpt",
  contentTr: "<p>Metin</p>",
  contentEn: "<p>Text</p>",
};

beforeEach(async () => {
  await resetDatabase();
  await seed(prisma);
});

describe("Profile", () => {
  it("keeps usernames lowercase, well-formed and unique", async () => {
    await prisma.profile.update({ where: { id: SEED_USER_ID }, data: { username: "ada.l" } });
    for (const bad of ["Ada.L", "ab", "a..b", "_ada", "ada-l", "x".repeat(31)]) {
      expect(
        await sqlError(`UPDATE "Profile" SET username = '${bad}' WHERE id = '${SEED_ADMIN_ID}'`),
        bad,
      ).toContain("Profile_username_format");
    }
    expect(
      await sqlError(`UPDATE "Profile" SET username = 'ada.l' WHERE id = '${SEED_ADMIN_ID}'`),
    ).toContain("Profile_username_key");
  });

  it("requires a reason for a ban and an end after its start", async () => {
    const ban = (sql: string) =>
      sqlError(`UPDATE "Profile" SET ${sql} WHERE id = '${SEED_USER_ID}'`);
    expect(await ban(`"bannedAt" = now()`)).toContain("Profile_ban_consistency");
    expect(
      await ban(
        `"bannedAt" = now(), "banReason" = 'spam', "bannedUntil" = now() - interval '1 day'`,
      ),
    ).toContain("Profile_ban_consistency");
    expect(await ban(`"bannedAt" = now(), "banReason" = 'spam'`)).toBeNull(); // permanent
    expect(
      await ban(`"bannedAt" = NULL, "banReason" = NULL, "bannedUntil" = NULL, "bannedById" = NULL`),
    ).toBeNull(); // lifted
  });

  it("defaults the display name to the full name", async () => {
    const user = await prisma.profile.findUniqueOrThrow({ where: { id: SEED_USER_ID } });
    expect(user.displayNamePreference).toBe("FULL_NAME");
  });
});

describe("BlogPost status and the legacy published flag", () => {
  it("syncs status from published (old code) and published from status (new code)", async () => {
    const legacy = await prisma.blogPost.create({
      data: { ...bilingual, slug: "legacy", published: true, authorId: SEED_ADMIN_ID },
    });
    expect(legacy).toMatchObject({ status: "PUBLISHED", published: true });
    expect(legacy.publishedAt).toBeInstanceOf(Date);

    const modern = await prisma.blogPost.create({
      data: { ...bilingual, slug: "modern", status: "PUBLISHED", authorId: SEED_ADMIN_ID },
    });
    expect(modern).toMatchObject({ status: "PUBLISHED", published: true });

    const drafted = await prisma.blogPost.update({
      where: { id: modern.id },
      data: { status: "DRAFT" },
    });
    expect(drafted).toMatchObject({ status: "DRAFT", published: false });

    const unpublished = await prisma.blogPost.update({
      where: { id: legacy.id },
      data: { published: false },
    });
    expect(unpublished).toMatchObject({ status: "DRAFT", published: false });

    // Both changed and disagreeing: status wins.
    const both = await prisma.blogPost.update({
      where: { id: legacy.id },
      data: { published: false, status: "PUBLISHED" },
    });
    expect(both).toMatchObject({ status: "PUBLISHED", published: true });
  });

  it("archives a community post unpublished through the legacy flag", async () => {
    const post = await prisma.blogPost.create({
      data: {
        slug: "community",
        kind: "COMMUNITY",
        language: "TR",
        titleTr: "Topluluk",
        excerptTr: "Özet",
        contentTr: "<p>x</p>",
        status: "PUBLISHED",
        authorId: SEED_USER_ID,
      },
    });
    const updated = await prisma.blogPost.update({
      where: { id: post.id },
      data: { published: false },
    });
    expect(updated.status).toBe("ARCHIVED");
  });

  it("enforces language rules: owner posts bilingual, community posts in their own language", async () => {
    const insert = (columns: string, values: string) =>
      sqlError(
        `INSERT INTO "BlogPost" (id, slug, "updatedAt", ${columns}) VALUES (gen_random_uuid()::text, gen_random_uuid()::text, now(), ${values})`,
      );
    expect(await insert(`"titleTr", "excerptTr", "contentTr"`, `'t', 'e', 'c'`)).toContain(
      "BlogPost_language_content",
    );
    expect(
      await insert(`kind, "titleEn", "excerptEn", "contentEn"`, `'COMMUNITY', 't', 'e', 'c'`),
    ).toContain("BlogPost_community_language");
    expect(
      await insert(
        `kind, language, "titleEn", "excerptEn", "contentEn"`,
        `'COMMUNITY', 'TR', 't', 'e', 'c'`,
      ),
    ).toContain("BlogPost_language_content");
    // A draft may hold empty strings for fields not written yet.
    expect(
      await insert(
        `kind, language, "titleTr", "excerptTr", "contentTr"`,
        `'COMMUNITY', 'TR', '', '', ''`,
      ),
    ).toBeNull();
  });

  it("keeps revision numbers positive and unique per post", async () => {
    const post = await prisma.blogPost.findUniqueOrThrow({ where: { slug: "hello-world" } });
    const revision = (number: number) =>
      prisma.blogPostRevision.create({
        data: {
          postId: post.id,
          number,
          title: "t",
          excerpt: "e",
          contentJson: { type: "doc", content: [] },
          contentHtml: "",
        },
      });
    await revision(1);
    await expect(revision(1)).rejects.toThrow();
    await expect(revision(0)).rejects.toThrow(/BlogPostRevision_number_positive/);
  });
});

describe("public blog reads use status, never published", () => {
  // Make the two columns disagree on purpose: only possible with the sync trigger and the
  // consistency CHECK switched off. Restored after the test, exactly as the migration defines them.
  beforeEach(async () => {
    await prisma.$executeRawUnsafe(`ALTER TABLE "BlogPost" DISABLE TRIGGER blog_post_status_sync`);
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "BlogPost" DROP CONSTRAINT "BlogPost_published_matches_status"`,
    );
  });
  afterEach(async () => {
    await prisma.blogPost.deleteMany({ where: { slug: { in: ["by-status", "by-flag"] } } });
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_published_matches_status" CHECK ("published" = ("status" = 'PUBLISHED'))`,
    );
    await prisma.$executeRawUnsafe(`ALTER TABLE "BlogPost" ENABLE TRIGGER blog_post_status_sync`);
  });

  it("shows a post only when its status is PUBLISHED", async () => {
    const tag = await prisma.tag.findUniqueOrThrow({ where: { slug: "python" } });
    const make = (slug: string, status: "PUBLISHED" | "DRAFT", published: boolean) =>
      prisma.blogPost.create({
        data: {
          ...bilingual,
          slug,
          status,
          published,
          publishedAt: new Date(),
          authorId: SEED_ADMIN_ID,
          tags: { create: { tagId: tag.id } },
        },
      });
    const visible = await make("by-status", "PUBLISHED", false);
    const hidden = await make("by-flag", "DRAFT", true);

    const slugsOf = (rows: { slug: string }[]) => rows.map((row) => row.slug);
    expect(slugsOf(await posts.getPublishedPosts())).toContain("by-status");
    expect(slugsOf(await posts.getPublishedPosts())).not.toContain("by-flag");
    expect(await posts.getPublishedPostSlugs()).toContain("by-status");
    expect(await posts.getPublishedPostSlugs()).not.toContain("by-flag");
    expect(await posts.getPublishedPostBySlug("by-status")).not.toBeNull();
    expect(await posts.getPublishedPostBySlug("by-flag")).toBeNull();
    expect(slugsOf(await home.getHomePosts())).toContain("by-status");
    expect(slugsOf(await home.getHomePosts())).not.toContain("by-flag");
    expect(await interactions.findPublishedPost(visible.id)).not.toBeNull();
    expect(await interactions.findPublishedPost(hidden.id)).toBeNull();

    const skill = await skills.getSkillPage("python");
    const skillPosts = skill.kind === "found" ? slugsOf(skill.skill.posts) : [];
    expect(skillPosts).toContain("by-status");
    expect(skillPosts).not.toContain("by-flag");
  });
});

describe("MediaFile ownership", () => {
  const file = (id: string, extra: string) =>
    sqlError(
      `INSERT INTO "MediaFile" (id, name, type, size, path, "contentHash", scope, "ownerKey", "ownerId", purpose)
       VALUES ('${id}', 'f', 'image/webp', 1, 'p/${id}', ${extra})`,
    );

  it("keeps scope, owner key and owner consistent", async () => {
    expect(await file("a1", `'h', 'ADMIN', 'admin', NULL, 'CONTENT'`)).toBeNull();
    expect(await file("a2", `'h2', 'ADMIN', 'admin', '${SEED_USER_ID}', 'CONTENT'`)).toContain(
      "MediaFile_owner_consistency",
    );
    expect(await file("u1", `'h3', 'USER', 'admin', '${SEED_USER_ID}', 'CONTENT'`)).toContain(
      "MediaFile_owner_consistency",
    );
    expect(
      await file("u2", `'h4', 'USER', '${SEED_USER_ID}', '${SEED_ADMIN_ID}', 'CONTENT'`),
    ).toContain("MediaFile_owner_consistency");
  });

  it("deduplicates per owner: the same bytes may exist once per owner", async () => {
    expect(await file("a1", `'same', 'ADMIN', 'admin', NULL, 'CONTENT'`)).toBeNull();
    expect(
      await file("u1", `'same', 'USER', '${SEED_USER_ID}', '${SEED_USER_ID}', 'CONTENT'`),
    ).toBeNull();
    expect(
      await file("u2", `'same', 'USER', '${SEED_USER_ID}', '${SEED_USER_ID}', 'AVATAR'`),
    ).toContain("MediaFile_ownerKey_contentHash_key");
  });

  it("keeps a user's files (owner key) when the account is deleted", async () => {
    await file("u1", `'x', 'USER', '${SEED_USER_ID}', '${SEED_USER_ID}', 'CONTENT'`);
    await prisma.profile.delete({ where: { id: SEED_USER_ID } });
    const row = await prisma.mediaFile.findUniqueOrThrow({ where: { id: "u1" } });
    expect(row).toMatchObject({ ownerId: null, ownerKey: SEED_USER_ID, scope: "USER" });
  });
});

describe("UsageCounter", () => {
  it("counts by the Europe/Istanbul day whatever the session time zone", async () => {
    for (const zone of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
      const [row] = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE '${zone}'`);
        await tx.$executeRawUnsafe(
          `INSERT INTO "UsageCounter" ("userId", metric, value) VALUES ('${SEED_USER_ID}', 'POSTS_SUBMITTED', 1)
           ON CONFLICT ("userId", metric, day) DO UPDATE SET value = "UsageCounter".value + 1`,
        );
        return tx.$queryRaw<{ day: string; epoch: number }[]>`
          SELECT to_char(day, 'YYYY-MM-DD') AS day, extract(epoch FROM now())::float8 AS epoch
          FROM "UsageCounter" WHERE "userId" = ${SEED_USER_ID}`;
      });
      const istanbul = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
        new Date((row?.epoch ?? 0) * 1000),
      );
      expect(row?.day, zone).toBe(istanbul);
    }
    const counters = await prisma.usageCounter.findMany();
    // One day, one row, counted three times.
    expect(counters).toHaveLength(1);
    expect(counters[0]?.value).toBe(BigInt(3));
  });

  it("never goes negative", async () => {
    expect(
      await sqlError(
        `INSERT INTO "UsageCounter" ("userId", metric, value) VALUES ('${SEED_USER_ID}', 'IMAGES_UPLOADED', -1)`,
      ),
    ).toContain("UsageCounter_value_nonnegative");
  });
});

describe("PlatformSettings", () => {
  it("has one row with the approved defaults", async () => {
    const settings = await prisma.platformSettings.findUniqueOrThrow({ where: { id: "main" } });
    expect(settings).toMatchObject({
      dailyPostSubmissions: 3,
      maxPendingItems: 5,
      dailyRevisionSubmissions: 10,
      titleMaxLength: 120,
      excerptMaxLength: 300,
      contentMaxChars: 60000,
      maxImagesPerPost: 15,
      maxImageBytes: 5 * 1024 * 1024,
      dailyImageCount: 30,
      dailyImageBytes: BigInt(50 * 1024 * 1024),
      storageQuotaBytes: BigInt(200 * 1024 * 1024),
      autosaveMinIntervalSeconds: 10,
      usernameCooldownDays: 30,
      unusedImageAgeDays: 30,
      auditRetentionMonths: 12,
    });
    expect(
      await sqlError(`INSERT INTO "PlatformSettings" (id, "updatedAt") VALUES ('other', now())`),
    ).toContain("PlatformSettings_single_row");
    expect(await sqlError(`UPDATE "PlatformSettings" SET "maxPendingItems" = 0`)).toContain(
      "PlatformSettings_positive",
    );
  });
});

describe("NotificationChannelConfig", () => {
  const insert = (values: string) =>
    sqlError(
      `INSERT INTO "NotificationChannelConfig" (channel, status, enabled, "configVersion", "verifiedConfigVersion", "secretCiphertext", "secretIv", "secretAuthTag", "secretKeyVersion", "updatedAt")
       VALUES (${values}, now())`,
    );
  const secret = `'\\x01'::bytea, decode(repeat('00', 12), 'hex'), decode(repeat('00', 16), 'hex'), 1`;

  it("starts off and unconfigured", async () => {
    await prisma.notificationChannelConfig.create({ data: { channel: "SMS" } });
    expect(
      await prisma.notificationChannelConfig.findUnique({ where: { channel: "SMS" } }),
    ).toMatchObject({ status: "UNCONFIGURED", enabled: false });
  });

  it("can be enabled only after the current configuration passed a test", async () => {
    expect(await insert(`'SMS', 'CONFIGURED', true, 1, NULL, ${secret}`)).toContain(
      "NotificationChannelConfig_enabled_verified",
    );
    expect(await insert(`'SMS', 'VERIFIED', true, 2, 1, ${secret}`)).toContain(
      "NotificationChannelConfig_enabled_verified",
    );
    // NULL-safe: a missing verified version must not slip through.
    expect(await insert(`'SMS', 'VERIFIED', true, 2, NULL, ${secret}`)).toContain(
      "NotificationChannelConfig_enabled_verified",
    );
    expect(await insert(`'SMS', 'VERIFIED', true, 2, 2, ${secret}`)).toBeNull();
  });

  it("stores secrets only as complete AES-GCM parts", async () => {
    expect(
      await insert(`'WHATSAPP', 'CONFIGURED', false, 1, NULL, '\\x01'::bytea, NULL, NULL, NULL`),
    ).toContain("NotificationChannelConfig_secret_parts");
    expect(
      await insert(
        `'WHATSAPP', 'CONFIGURED', false, 1, NULL, '\\x01'::bytea, decode(repeat('00', 11), 'hex'), decode(repeat('00', 16), 'hex'), 1`,
      ),
    ).toContain("NotificationChannelConfig_secret_parts");
  });

  it("takes quiet hours only as a complete pair of minutes", async () => {
    const quiet = (start: string, end: string) =>
      sqlError(
        `INSERT INTO "NotificationChannelSetting" ("userId", channel, "quietStartMin", "quietEndMin", "updatedAt")
         VALUES ('${SEED_ADMIN_ID}', 'SMS', ${start}, ${end}, now())`,
      );
    expect(await quiet("1320", "NULL")).toContain("NotificationChannelSetting_quiet_hours");
    expect(await quiet("1320", "1440")).toContain("NotificationChannelSetting_quiet_hours");
    expect(await quiet("1320", "420")).toBeNull();
  });

  it("exists only for the external channels", async () => {
    expect(
      await insert(`'IN_APP', 'UNCONFIGURED', false, 0, NULL, NULL, NULL, NULL, NULL`),
    ).toContain("NotificationChannelConfig_external_only");
  });
});

describe("AuditLog", () => {
  const write = (action: string, occurredAt: string) =>
    prisma.$executeRawUnsafe(
      `INSERT INTO "AuditLog" (id, "occurredAt", "actorType", action, outcome)
       VALUES (gen_random_uuid()::text, '${occurredAt}', 'SYSTEM', '${action}', 'SUCCESS')`,
    );

  it("is append-only: UPDATE, DELETE and TRUNCATE are rejected", async () => {
    await write("test.created", "2026-01-01T00:00:00Z");
    expect(await sqlError(`UPDATE "AuditLog" SET action = 'tampered'`)).toContain("append-only");
    expect(await sqlError(`DELETE FROM "AuditLog"`)).toContain("append-only");
    expect(await sqlError(`TRUNCATE "AuditLog"`)).toContain("append-only");
    expect(await prisma.auditLog.count()).toBe(1);
  });

  it("purges only through the retention function, only before the cutoff", async () => {
    await write("old", "2024-01-01T00:00:00Z");
    await write("new", "2026-06-01T00:00:00Z");
    const [result] = await prisma.$queryRaw<{ removed: number }[]>`
      SELECT app_private.purge_audit_log('2025-01-01T00:00:00Z'::timestamptz) AS removed`;
    expect(result?.removed).toBe(1);
    expect((await prisma.auditLog.findMany()).map((row) => row.action)).toEqual(["new"]);
    // The permission ends with the purge statement.
    expect(await sqlError(`DELETE FROM "AuditLog"`)).toContain("append-only");
  });

  it("stores IP addresses as inet", async () => {
    await prisma.auditLog.create({
      data: {
        actorType: "ANONYMOUS",
        action: "auth.login_failed",
        outcome: "FAILURE",
        ipAddress: "2001:db8::1",
      },
    });
    await expect(
      prisma.auditLog.create({
        data: { actorType: "ANONYMOUS", action: "x", outcome: "FAILURE", ipAddress: "not-an-ip" },
      }),
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
  });
});
