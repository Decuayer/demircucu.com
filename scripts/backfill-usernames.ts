/**
 * Gives every profile without a username a proposed one (community phase, G2), and records that
 * the user still has to confirm it.
 *
 *   (set -a; . ./.env.prod.local; set +a; npx tsx scripts/backfill-usernames.ts)          # dry run
 *   (set -a; . ./.env.prod.local; set +a; npx tsx scripts/backfill-usernames.ts --apply)
 *
 * Rules: the name in username form ("Demir Cücü" -> "demir.cucu"), else "user_" and six random
 * characters; never the e-mail address, which would leak part of it into public URLs. Collisions
 * and reserved words get "_2", "_3", ... (lib/users/username.ts); ADMIN profiles may keep a
 * reserved name (the owner's own account may be "demir.cucu").
 *
 * For each changed profile:
 *   - `username` is set, `usernameConfirmedAt` and `usernameChangedAt` stay null: the onboarding
 *     step "confirm or change your username" is shown and the first change has no cooldown;
 *   - `onboardingCompletedAt` is set when the profile has a name (nothing else is required);
 *   - Supabase only: `app_metadata.onboarded` is set to false, so the proxy sends the user to the
 *     confirmation step (it becomes true when onboarding and the confirmation are both done).
 *
 * Dry run by default: everything runs in one transaction that is rolled back. Idempotent: only
 * profiles without a username are touched, and `onboarded` is written only where it is missing.
 * An advisory lock keeps two runs from overlapping.
 *
 * Output: counts on the terminal; the per-profile plan (with names) goes to a file under .local/
 * (git-ignored, mode 600), never to the terminal.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { firstFreeUsername, randomUsername, usernameFromName } from "../lib/users/username";

export interface ProfileRow {
  id: string;
  name: string | null;
  role: "USER" | "MODERATOR" | "ADMIN";
}

export interface PlannedUsername {
  id: string;
  name: string | null;
  base: string | null;
  username: string;
  note: "fromName" | "collision" | "noUsableName";
}

/** Pure planning step: deterministic except for the random fallback. */
export function planUsernames(
  profiles: readonly ProfileRow[],
  existing: Iterable<string>,
  random: () => string = randomUsername,
): PlannedUsername[] {
  const taken = new Set(existing);
  return profiles.map((profile) => {
    const base = usernameFromName(profile.name);
    let username: string;
    let note: PlannedUsername["note"];
    // Reserved words keep others from posing as the site owner; admins may use them.
    const fromName = base
      ? firstFreeUsername(base, (candidate) => taken.has(candidate), {
          allowReserved: profile.role === "ADMIN",
        })
      : null;
    if (fromName) {
      username = fromName;
      note = username === base ? "fromName" : "collision";
    } else {
      do {
        username = random();
      } while (taken.has(username));
      note = "noUsableName";
    }
    taken.add(username);
    return { id: profile.id, name: profile.name, base, username, note };
  });
}

export interface BackfillResult {
  apply: boolean;
  plan: PlannedUsername[];
  onboardingCompleted: number;
  onboardedFlagsWritten: number;
  authSchema: boolean;
}

const LOCK_KEY = "backfill-usernames";

export async function runUsernameBackfill(
  db: Client,
  options: { apply: boolean; random?: () => string },
): Promise<BackfillResult> {
  await db.query("BEGIN");
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [LOCK_KEY]);
    const { rows: profiles } = await db.query<ProfileRow>(
      `SELECT id, name, role::text AS role FROM "Profile"
       WHERE username IS NULL ORDER BY "createdAt", id FOR UPDATE`,
    );
    const { rows: existing } = await db.query<{ username: string }>(
      `SELECT username FROM "Profile" WHERE username IS NOT NULL`,
    );
    const plan = planUsernames(
      profiles,
      existing.map((row) => row.username),
      options.random,
    );

    let onboardingCompleted = 0;
    let onboardedFlagsWritten = 0;
    for (const item of plan) {
      await db.query(
        `UPDATE "Profile" SET username = $2, "updatedAt" = now() WHERE id = $1 AND username IS NULL`,
        [item.id, item.username],
      );
    }
    const ids = plan.map((item) => item.id);
    if (ids.length > 0) {
      const completed = await db.query(
        `UPDATE "Profile" SET "onboardingCompletedAt" = now()
         WHERE id = ANY($1::text[]) AND "onboardingCompletedAt" IS NULL
           AND NULLIF(btrim(name), '') IS NOT NULL`,
        [ids],
      );
      onboardingCompleted = completed.rowCount ?? 0;
    }

    const { rows: authRows } = await db.query<{ exists: boolean }>(
      `SELECT to_regclass('auth.users') IS NOT NULL AS exists`,
    );
    const authSchema = authRows[0]?.exists ?? false;
    if (authSchema && ids.length > 0) {
      const flagged = await db.query(
        `UPDATE auth.users
         SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"onboarded": false}'::jsonb
         WHERE id::text = ANY($1::text[]) AND NOT (COALESCE(raw_app_meta_data, '{}'::jsonb) ? 'onboarded')`,
        [ids],
      );
      onboardedFlagsWritten = flagged.rowCount ?? 0;
    }

    await db.query(options.apply ? "COMMIT" : "ROLLBACK");
    return { apply: options.apply, plan, onboardingCompleted, onboardedFlagsWritten, authSchema };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

function reportLines(plan: readonly PlannedUsername[]): string {
  const clean = (value: string | null) => (value ?? "").replace(/[\t\r\n]/g, " ");
  const rows = plan.map((item) =>
    [item.id, clean(item.name), item.base ?? "", item.username, item.note].join("\t"),
  );
  return ["profile_id\tname\tbase\tusername\tnote", ...rows].join("\n") + "\n";
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("Set DIRECT_URL (or DATABASE_URL).");
    process.exit(1);
  }
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const result = await runUsernameBackfill(db, { apply });
    const dir = path.join(process.cwd(), ".local");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(dir, `username-backfill-${apply ? "apply" : "dry-run"}-${stamp}.tsv`);
    writeFileSync(file, reportLines(result.plan), { mode: 0o600 });

    const count = (note: PlannedUsername["note"]) =>
      result.plan.filter((item) => item.note === note).length;
    console.log(
      JSON.stringify(
        {
          mode: apply ? "apply (committed)" : "dry run (rolled back)",
          profilesWithoutUsername: result.plan.length,
          fromName: count("fromName"),
          collisions: count("collision"),
          randomFallback: count("noUsableName"),
          onboardingCompleted: result.onboardingCompleted,
          onboardedFlagsWritten: result.onboardedFlagsWritten,
          supabaseAuth: result.authSchema,
          report: path.relative(process.cwd(), file),
        },
        null,
        2,
      ),
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1]?.endsWith("backfill-usernames.ts")) {
  main().catch((error: unknown) => {
    console.error("backfill failed:", error instanceof Error ? error.name : "unknown");
    process.exit(1);
  });
}
