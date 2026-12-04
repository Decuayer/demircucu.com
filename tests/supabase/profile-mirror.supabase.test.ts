import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { createClient } from "@supabase/supabase-js";
import { localSupabase } from "./env";
import { runUsernameBackfill } from "@/scripts/backfill-usernames";

/**
 * Community phase 1: the auth.users triggers mirror sign-in data into Profile and never block a
 * sign-up or a sign-in, even when writing the profile fails.
 */
const env = localSupabase();
const db = new Client({ connectionString: env.dbUrl });
const admin = createClient(env.apiUrl, env.secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const PASSWORD = "Mirror-Test-12";
const created: string[] = [];

beforeAll(() => db.connect());
afterAll(async () => {
  for (const id of created) await admin.auth.admin.deleteUser(id);
  await db.end();
});

interface MirroredProfile {
  name: string | null;
  emailVerifiedAt: Date | null;
  lastSignInAt: Date | null;
  authProviders: string[];
}

async function profile(id: string): Promise<MirroredProfile | undefined> {
  const { rows } = await db.query<MirroredProfile>(
    `SELECT name, "emailVerifiedAt", "lastSignInAt", "authProviders" FROM public."Profile" WHERE id = $1`,
    [id],
  );
  return rows[0];
}

async function createUser(metadata: Record<string, unknown> = {}, email?: string) {
  const address = email ?? `mirror-${randomUUID()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email: address,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (error || !data.user) throw error ?? new Error("no user");
  created.push(data.user.id);
  return { id: data.user.id, email: address };
}

async function signIn(email: string) {
  const client = createClient(env.apiUrl, env.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return client.auth.signInWithPassword({ email, password: PASSWORD });
}

/** A temporary CHECK that makes writing one profile fail; NOT VALID leaves other rows alone. */
async function withFailingProfile<T>(predicate: string, run: () => Promise<T>): Promise<T> {
  const name = `tmp_mirror_failure_${randomUUID().slice(0, 8)}`;
  await db.query(
    `ALTER TABLE public."Profile" ADD CONSTRAINT ${name} CHECK (${predicate}) NOT VALID`,
  );
  try {
    return await run();
  } finally {
    await db.query(`ALTER TABLE public."Profile" DROP CONSTRAINT ${name}`);
  }
}

describe("auth.users -> Profile mirroring", () => {
  it("takes the name from full_name when name is missing (Google, LinkedIn)", async () => {
    const user = await createUser({ full_name: "  Grace Hopper " });
    expect((await profile(user.id))?.name).toBe("Grace Hopper");
  });

  it("mirrors the confirmation time and the providers", async () => {
    const user = await createUser({ name: "Mirror" });
    const mirrored = await profile(user.id);
    expect(mirrored?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(mirrored?.authProviders).toEqual(["email"]);
  });

  it("records the last sign-in", async () => {
    const user = await createUser({ name: "Signer" });
    expect((await profile(user.id))?.lastSignInAt).toBeNull();
    const { error } = await signIn(user.email);
    expect(error).toBeNull();
    expect((await profile(user.id))?.lastSignInAt).toBeInstanceOf(Date);
  });
});

describe("a failing mirror never blocks Auth", () => {
  it("lets the user sign in when the profile update fails", async () => {
    const user = await createUser({ name: "Blocked Mirror" });
    const result = await withFailingProfile(`id <> '${user.id}' OR "lastSignInAt" IS NULL`, () =>
      signIn(user.email),
    );
    expect(result.error).toBeNull();
    expect(result.data.session).not.toBeNull();
    // The write was skipped (and logged as a warning), the sign-in went through.
    expect((await profile(user.id))?.lastSignInAt).toBeNull();
  });

  it("lets the user sign up when creating the profile fails", async () => {
    const email = `no-profile-${randomUUID()}@example.test`;
    const user = await withFailingProfile(`email <> '${email}'`, () => createUser({}, email));
    expect(user.id).toBeTruthy();
    expect(await profile(user.id)).toBeUndefined();
  });
});

describe("username backfill on Supabase", () => {
  it("marks proposed usernames as unconfirmed in app_metadata (dry run, rolled back)", async () => {
    const user = await createUser({ name: "Backfill Person" });
    const backfill = new Client({ connectionString: env.dbUrl });
    await backfill.connect();
    try {
      const result = await runUsernameBackfill(backfill, { apply: false });
      expect(result.authSchema).toBe(true);
      expect(result.plan.map((item) => item.id)).toContain(user.id);
      expect(result.onboardedFlagsWritten).toBeGreaterThanOrEqual(1);
    } finally {
      await backfill.end();
    }
    const { rows } = await db.query<{ onboarded: string | null }>(
      `SELECT raw_app_meta_data ->> 'onboarded' AS onboarded FROM auth.users WHERE id = $1`,
      [user.id],
    );
    expect(rows[0]?.onboarded).toBeNull();
  });
});
