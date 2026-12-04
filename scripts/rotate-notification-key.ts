/**
 * Re-encrypts the SMS / WhatsApp credentials with the current NOTIFICATION_SECRETS_KEY after a
 * key rotation (docs/notifications.md):
 *
 *   1. Generate a key: `openssl rand -base64 32`.
 *   2. Set it as NOTIFICATION_SECRETS_KEY with NOTIFICATION_SECRETS_KEY_VERSION one higher; move
 *      the old key and version to NOTIFICATION_SECRETS_KEY_PREVIOUS / _PREVIOUS_VERSION. Deploy.
 *   3. (set -a; . ./.env.prod.local; set +a; npx tsx scripts/rotate-notification-key.ts)          # dry run
 *      (set -a; . ./.env.prod.local; set +a; npx tsx scripts/rotate-notification-key.ts --apply)
 *   4. Remove the _PREVIOUS variables.
 *
 * Dry run by default (rolled back). Idempotent: rows already on the current key are skipped. The
 * configuration version (and with it the AAD) does not change, so a verified channel stays
 * verified. Prints counts only, never values.
 */
import { Client } from "pg";
import type { NotificationChannelKind } from "@prisma/client";
import { currentKey, decryptSecrets, encryptSecrets } from "../lib/notifications/secrets";

interface Row {
  channel: NotificationChannelKind;
  configVersion: number;
  secretCiphertext: Buffer;
  secretIv: Buffer;
  secretAuthTag: Buffer;
  secretKeyVersion: number;
}

export async function rotateNotificationKey(
  db: Client,
  options: { apply: boolean; env?: Record<string, string | undefined> },
): Promise<{ rotated: number; current: number }> {
  const env = options.env ?? process.env;
  const key = currentKey(env);
  if (!key) throw new Error("NOTIFICATION_SECRETS_KEY is not set");
  await db.query("BEGIN");
  try {
    const { rows } = await db.query<Row>(
      `SELECT channel, "configVersion", "secretCiphertext", "secretIv", "secretAuthTag", "secretKeyVersion"
       FROM "NotificationChannelConfig" WHERE "secretCiphertext" IS NOT NULL FOR UPDATE`,
    );
    let rotated = 0;
    for (const row of rows) {
      if (row.secretKeyVersion === key.version) continue;
      const values = decryptSecrets(
        {
          ciphertext: row.secretCiphertext,
          iv: row.secretIv,
          authTag: row.secretAuthTag,
          keyVersion: row.secretKeyVersion,
        },
        row.channel,
        row.configVersion,
        env,
      );
      const encrypted = encryptSecrets(values, row.channel, row.configVersion, env);
      await db.query(
        `UPDATE "NotificationChannelConfig"
         SET "secretCiphertext" = $2, "secretIv" = $3, "secretAuthTag" = $4, "secretKeyVersion" = $5, "updatedAt" = now()
         WHERE channel = $1`,
        [row.channel, encrypted.ciphertext, encrypted.iv, encrypted.authTag, encrypted.keyVersion],
      );
      rotated++;
    }
    await db.query(options.apply ? "COMMIT" : "ROLLBACK");
    return { rotated, current: rows.length - rotated };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const db = new Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await db.connect();
  try {
    const result = await rotateNotificationKey(db, { apply });
    console.log(
      JSON.stringify({ mode: apply ? "apply (committed)" : "dry run (rolled back)", ...result }),
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1]?.endsWith("rotate-notification-key.ts")) {
  main().catch((error: unknown) => {
    console.error("rotation failed:", error instanceof Error ? error.message : "unknown");
    process.exit(1);
  });
}
