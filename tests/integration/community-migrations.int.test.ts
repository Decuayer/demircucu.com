/**
 * Replays every migration on a scratch database: the migrations before the community phase,
 * then legacy-shaped rows (as in production on 2026-12-04), then the seven community migrations.
 * Checks that existing data is kept and backfilled, and that the NULL-safe CHECK constraints hold
 * on a database built from the migration files alone. The shared test database cannot be used:
 * it already has every migration applied.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTestDatabaseUrl } from "@/tests/setup/test-db";

const FIRST_COMMUNITY = "20261204100000_community_identity";
const MIGRATIONS_DIR = path.join(process.cwd(), "prisma/migrations");

const baseUrl = new URL(resolveTestDatabaseUrl());
const dbName = `${baseUrl.pathname.slice(1)}_community`;
const scratchUrl = new URL(baseUrl);
scratchUrl.pathname = `/${dbName}`;

const migrationSql = (name: string) =>
  readFileSync(path.join(MIGRATIONS_DIR, name, "migration.sql"), "utf8");

let db: Client;

async function sqlError(sql: string): Promise<string | null> {
  try {
    await db.query("SAVEPOINT probe");
    await db.query(sql);
    await db.query("ROLLBACK TO SAVEPOINT probe");
    return null;
  } catch (error) {
    await db.query("ROLLBACK TO SAVEPOINT probe");
    return error instanceof Error ? error.message : String(error);
  }
}

beforeAll(async () => {
  const admin = new Client({ connectionString: baseUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  db = new Client({ connectionString: scratchUrl.toString() });
  await db.connect();
  const names = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const before = names.filter((name) => name < FIRST_COMMUNITY);
  const community = names.filter((name) => name >= FIRST_COMMUNITY);
  expect(community).toHaveLength(7);
  for (const name of before) await db.query(migrationSql(name));

  await db.query(`
    INSERT INTO "Profile" (id, email, name, role, "updatedAt") VALUES
      ('u-admin', 'owner@example.test', 'Owner', 'ADMIN', now()),
      ('u-user', 'user@example.test', NULL, 'USER', now());

    INSERT INTO "BlogPost" (id, "titleTr", "titleEn", slug, "excerptTr", "excerptEn", "contentTr",
      "contentEn", published, "authorId", "createdAt", "updatedAt") VALUES
      ('b-live', 'Canlı', 'Live', 'live', 'e', 'e', 'c', 'c', true, 'u-admin', '2026-03-01T10:00:00Z', now()),
      ('b-draft', 'Taslak', 'Draft', 'draft', 'e', 'e', 'c', 'c', false, 'u-admin', '2026-04-01T10:00:00Z', now()),
      ('b-orphan', 'Yetim', 'Orphan', 'orphan', 'e', 'e', 'c', 'c', true, 'u-gone', '2026-05-01T10:00:00Z', now());

    INSERT INTO "MediaFile" (id, name, type, size, path, "contentHash") VALUES
      ('m1', 'cover', 'image/webp', 10, 'blog/a.webp', 'hash-a'),
      ('m2', 'doc', 'application/pdf', 20, 'general/b.pdf', NULL);

    INSERT INTO "ContactMessage" (id, name, email, message) VALUES ('c1', 'A', 'a@example.test', 'hello there');
  `);

  for (const name of community) await db.query(migrationSql(name));
  await db.query("BEGIN");
});

afterAll(async () => {
  await db.query("ROLLBACK");
  await db.end();
  const admin = new Client({ connectionString: baseUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.end();
});

describe("community migrations on existing data", () => {
  it("backfills blog status from published and keeps the publication date", async () => {
    const { rows } = await db.query(
      `SELECT id, status, published, kind, language, "publishedAt", "createdAt", "authorId"
       FROM "BlogPost" ORDER BY id`,
    );
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    expect(byId["b-live"]).toMatchObject({ status: "PUBLISHED", published: true, kind: "OWNER" });
    expect(byId["b-live"].publishedAt).toEqual(byId["b-live"].createdAt);
    expect(byId["b-draft"]).toMatchObject({ status: "DRAFT", published: false, publishedAt: null });
    expect(byId["b-live"].language).toBeNull();
    // An author id without a profile becomes NULL before the foreign key is added.
    expect(byId["b-orphan"]).toMatchObject({ authorId: null, status: "PUBLISHED" });
    expect(byId["b-live"].authorId).toBe("u-admin");
  });

  it("puts existing files in the admin library with their hashes", async () => {
    const { rows } = await db.query(
      `SELECT id, scope, "ownerKey", "ownerId", purpose, "contentHash" FROM "MediaFile" ORDER BY id`,
    );
    expect(rows).toEqual([
      {
        id: "m1",
        scope: "ADMIN",
        ownerKey: "admin",
        ownerId: null,
        purpose: "CONTENT",
        contentHash: "hash-a",
      },
      {
        id: "m2",
        scope: "ADMIN",
        ownerKey: "admin",
        ownerId: null,
        purpose: "CONTENT",
        contentHash: null,
      },
    ]);
  });

  it("keeps profiles and gives them the new defaults", async () => {
    const { rows } = await db.query(
      `SELECT id, username, "displayNamePreference", "onboardingCompletedAt", "bannedAt"
       FROM "Profile" ORDER BY id`,
    );
    expect(rows).toEqual([
      {
        id: "u-admin",
        username: null,
        displayNamePreference: "FULL_NAME",
        onboardingCompletedAt: null,
        bannedAt: null,
      },
      {
        id: "u-user",
        username: null,
        displayNamePreference: "FULL_NAME",
        onboardingCompletedAt: null,
        bannedAt: null,
      },
    ]);
    const roles = await db.query(`SELECT unnest(enum_range(NULL::"Role"))::text AS role`);
    expect(roles.rows.map((row) => row.role)).toEqual(["USER", "ADMIN", "MODERATOR"]);
  });

  it("creates the settings row and keeps contact messages", async () => {
    const settings = await db.query(`SELECT id, "maxPendingItems" FROM "PlatformSettings"`);
    expect(settings.rows).toEqual([{ id: "main", maxPendingItems: 5 }]);
    const messages = await db.query(`SELECT id, "archivedAt" FROM "ContactMessage"`);
    expect(messages.rows).toEqual([{ id: "c1", archivedAt: null }]);
  });

  it("enables row level security on every table", async () => {
    const { rows } = await db.query(
      `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });
});

describe("NULL-safe constraints (a NULL CHECK result would let the row through)", () => {
  it("rejects an owner post missing one language", async () => {
    expect(
      await sqlError(
        `INSERT INTO "BlogPost" (id, slug, "updatedAt", "titleTr", "excerptTr", "contentTr")
         VALUES ('x1', 'x1', now(), 't', 'e', 'c')`,
      ),
    ).toContain("BlogPost_language_content");
  });

  it("rejects a community post missing its own language's text", async () => {
    expect(
      await sqlError(
        `INSERT INTO "BlogPost" (id, slug, "updatedAt", kind, language, "titleEn", "excerptEn", "contentEn")
         VALUES ('x2', 'x2', now(), 'COMMUNITY', 'TR', 't', 'e', 'c')`,
      ),
    ).toContain("BlogPost_language_content");
  });

  it("rejects incomplete secrets and an unverified enabled channel", async () => {
    const insert = (values: string) =>
      sqlError(
        `INSERT INTO "NotificationChannelConfig" (channel, status, enabled, "configVersion", "verifiedConfigVersion",
           "secretCiphertext", "secretIv", "secretAuthTag", "secretKeyVersion", "updatedAt")
         VALUES (${values}, now())`,
      );
    expect(
      await insert(`'SMS', 'CONFIGURED', false, 1, NULL, '\\x01'::bytea, NULL, NULL, NULL`),
    ).toContain("NotificationChannelConfig_secret_parts");
    expect(await insert(`'SMS', 'VERIFIED', true, 1, NULL, NULL, NULL, NULL, NULL`)).toContain(
      "NotificationChannelConfig_enabled_verified",
    );
  });

  it("rejects half a quiet-hours pair", async () => {
    expect(
      await sqlError(
        `INSERT INTO "NotificationChannelSetting" ("userId", channel, "quietStartMin", "updatedAt")
         VALUES ('u-admin', 'SMS', 60, now())`,
      ),
    ).toContain("NotificationChannelSetting_quiet_hours");
  });
});
