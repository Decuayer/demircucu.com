import { prisma } from "@/lib/prisma";

/** Append-only table: TRUNCATE is rejected by a trigger, rows go through the purge function. */
const AUDIT_LOG = "AuditLog";

/**
 * Removes all rows from every application table in the test database.
 * Uses TRUNCATE ... CASCADE so join tables and relations are cleared together. The audit log is
 * emptied through `app_private.purge_audit_log`, the only delete path its triggers allow.
 */
export async function resetDatabase(): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (rows.some(({ tablename }) => tablename === AUDIT_LOG)) {
    await prisma.$queryRaw`SELECT app_private.purge_audit_log('infinity'::timestamptz)`;
  }
  const tables = rows
    .filter(({ tablename }) => tablename !== AUDIT_LOG)
    .map(({ tablename }) => `"public"."${tablename}"`)
    .join(", ");
  if (tables) await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}
