import "server-only";
import { prisma } from "@/lib/prisma";
import { consume } from "@/lib/rate-limit";
import { RATE_LIMITS } from "@/lib/rate-limit/policies";
import { dispatchEvent } from "./dispatch";
import { emitStandalone } from "./outbox";

/**
 * Events that come from patterns rather than one mutation. Each is emitted at most once per
 * window, so a flood of the same signal is one notification. Never throws.
 */

async function emitOnce(check: () => Promise<boolean>, emit: () => Promise<string>): Promise<void> {
  try {
    if (!(await check())) return;
    await dispatchEvent(await emit());
  } catch (error) {
    console.error(
      "[notifications] signal failed:",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

const since = (ms: number) => new Date(Date.now() - ms);

/** A new account, once per user (e-mail confirmation or the first social sign-in). */
export function signalRegistered(userId: string, method: string): Promise<void> {
  return emitOnce(
    async () =>
      (await prisma.notificationEvent.count({
        where: { type: "user.registered", targetId: userId },
      })) === 0,
    () =>
      emitStandalone(
        "user.registered",
        { userId, method },
        { targetType: "user", targetId: userId },
      ),
  );
}

/**
 * A failed password sign-in on an admin account: counted per account; past the threshold in the
 * window, one CRITICAL notification per hour.
 */
export async function signalAdminLoginFailure(email: string): Promise<void> {
  try {
    const profile = await prisma.profile.findUnique({
      where: { email },
      select: { id: true, role: true },
    });
    if (!profile || profile.role !== "ADMIN") return;
    const count = await consume(RATE_LIMITS.adminLoginFailures, profile.id);
    if (count.allowed) return;
    await emitOnce(
      async () =>
        (await prisma.notificationEvent.count({
          where: {
            type: "security.admin_login_failed_burst",
            targetId: profile.id,
            createdAt: { gte: since(3_600_000) },
          },
        })) === 0,
      () =>
        emitStandalone(
          "security.admin_login_failed_burst",
          { userId: profile.id, failures: RATE_LIMITS.adminLoginFailures.limit + 1 },
          { targetType: "user", targetId: profile.id },
        ),
    );
  } catch (error) {
    console.error(
      "[notifications] admin login signal failed:",
      error instanceof Error ? error.name : "unknown",
    );
  }
}

/** A user hit a quota: one notification per user and day. */
export function signalQuotaExceeded(userId: string, quota: string): Promise<void> {
  return emitOnce(
    async () =>
      (await prisma.notificationEvent.count({
        where: {
          type: "quota.exceeded_repeatedly",
          targetId: userId,
          createdAt: { gte: since(24 * 3_600_000) },
        },
      })) === 0,
    () =>
      emitStandalone(
        "quota.exceeded_repeatedly",
        { userId, quota },
        { targetType: "user", targetId: userId },
      ),
  );
}

/** A GitHub sync run that ended with errors. */
export function signalSyncFailed(runId: string, status: "ERROR" | "PARTIAL"): Promise<void> {
  return emitOnce(
    async () => true,
    () =>
      emitStandalone(
        "github_sync.failed",
        { runId, status },
        { targetType: "github_sync", targetId: runId },
      ),
  );
}
