import { beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { prisma } from "@/lib/prisma";
import { resetDatabase } from "../helpers/db";
import { resolveTestDatabaseUrl } from "@/tests/setup/test-db";
import { planUsernames, runUsernameBackfill } from "@/scripts/backfill-usernames";

async function withClient<T>(run: (db: Client) => Promise<T>): Promise<T> {
  const db = new Client({ connectionString: resolveTestDatabaseUrl() });
  await db.connect();
  try {
    return await run(db);
  } finally {
    await db.end();
  }
}

const profile = (id: string, name: string | null, username: string | null = null) =>
  prisma.profile.create({ data: { id, email: `${id}@example.test`, name, username } });

describe("planUsernames", () => {
  it("uses names, numbers collisions in order and falls back to user_ for unusable names", () => {
    let n = 0;
    const plan = planUsernames(
      [
        { id: "a", name: "Demir Cücü", role: "ADMIN" },
        { id: "b", name: "demir cucu", role: "USER" },
        { id: "c", name: null, role: "USER" },
        { id: "d", name: "Admin", role: "USER" },
        { id: "e", name: "Ada", role: "USER" },
      ],
      ["ada"],
      () => `user_${String(++n).padStart(6, "0")}`,
    );
    expect(plan.map((p) => [p.id, p.username, p.note])).toEqual([
      // The owner's admin account may take a reserved name; a user with the same name may not,
      // and numbering never makes an impersonating name acceptable: random instead.
      ["a", "demir.cucu", "fromName"],
      ["b", "user_000001", "noUsableName"],
      ["c", "user_000002", "noUsableName"],
      ["d", "user_000003", "noUsableName"],
      ["e", "ada_2", "collision"],
    ]);
  });

  it("never reuses a random fallback that is taken", () => {
    const values = ["user_aaaaaa", "user_aaaaaa", "user_bbbbbb"];
    const plan = planUsernames(
      [
        { id: "a", name: null, role: "USER" },
        { id: "b", name: null, role: "USER" },
      ],
      [],
      () => values.shift() ?? "user_zzzzzz",
    );
    expect(plan.map((p) => p.username)).toEqual(["user_aaaaaa", "user_bbbbbb"]);
  });
});

describe("backfill-usernames (database)", () => {
  beforeEach(async () => {
    await resetDatabase();
    await profile("p1", "Ayşe Yılmaz");
    await profile("p2", "Ayşe Yılmaz");
    await profile("p3", null);
    await profile("p4", "Taken", "ayse.yilmaz_2");
  });

  it("changes nothing in a dry run", async () => {
    const result = await withClient((db) => runUsernameBackfill(db, { apply: false }));
    expect(result.plan).toHaveLength(3);
    expect(result.authSchema).toBe(false);
    const rows = await prisma.profile.findMany({ where: { username: null } });
    expect(rows).toHaveLength(3);
  });

  it("applies once, skips existing usernames, and is idempotent", async () => {
    const result = await withClient((db) => runUsernameBackfill(db, { apply: true }));
    expect(result.onboardingCompleted).toBe(2);

    const byId = Object.fromEntries(
      (await prisma.profile.findMany()).map((p) => [p.id, p] as const),
    );
    expect(byId.p1?.username).toBe("ayse.yilmaz");
    // "ayse.yilmaz_2" already belongs to p4.
    expect(byId.p2?.username).toBe("ayse.yilmaz_3");
    expect(byId.p3?.username).toMatch(/^user_[a-z0-9]{6}$/);
    expect(byId.p4?.username).toBe("ayse.yilmaz_2");
    // Named profiles finished onboarding; nobody has confirmed the proposal yet.
    expect(byId.p1?.onboardingCompletedAt).not.toBeNull();
    expect(byId.p3?.onboardingCompletedAt).toBeNull();
    for (const id of ["p1", "p2", "p3"]) {
      expect(byId[id]?.usernameConfirmedAt).toBeNull();
      expect(byId[id]?.usernameChangedAt).toBeNull();
    }

    const again = await withClient((db) => runUsernameBackfill(db, { apply: true }));
    expect(again.plan).toEqual([]);
  });

  it("does not overlap with a concurrent run", async () => {
    const [first, second] = await Promise.all([
      withClient((db) => runUsernameBackfill(db, { apply: true })),
      withClient((db) => runUsernameBackfill(db, { apply: true })),
    ]);
    expect(first.plan.length + second.plan.length).toBe(3);
    const usernames = (await prisma.profile.findMany()).map((p) => p.username);
    expect(new Set(usernames).size).toBe(4);
  });
});
