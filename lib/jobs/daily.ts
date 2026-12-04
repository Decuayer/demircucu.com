import "server-only";
import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { CacheTags } from "@/lib/cache/tags";
import { runDailyAggregation } from "@/lib/analytics/job";
import { recordEvent, type AuditActor } from "@/lib/audit/record";
import {
  dispatchEvent,
  dispatchPending,
  retryDue,
  sendDigests,
} from "@/lib/notifications/dispatch";
import { emitStandalone } from "@/lib/notifications/outbox";

/**
 * The nightly job (one Vercel schedule, 00:15 UTC; the Hobby plan runs schedules once a day).
 * Steps run one after the other, each isolated: a failing step is recorded and reported as a
 * `system.job_failed` notification, and the next step runs anyway. Each step has a time budget
 * and works in batches, so the whole run stays inside the function's 300 seconds; anything left
 * over is picked up the next night.
 */

export interface StepResult {
  step: string;
  ok: boolean;
  ms: number;
  detail?: Record<string, number>;
  error?: string;
}

interface Step {
  name: string;
  budgetMs: number;
  run: (deadline: number, now: Date) => Promise<Record<string, number>>;
}

export const CRON_ACTOR: AuditActor = { id: null, type: "CRON", role: null };

export const DAILY_STEPS: Step[] = [
  {
    name: "analytics",
    budgetMs: 120_000,
    run: async (_deadline, now) => {
      const result = await runDailyAggregation(now);
      // Blog view counts are shown on cached public pages.
      if (result.updatedPosts > 0) revalidateTag(CacheTags.posts, { expire: 0 });
      return {
        aggregatedDays: result.aggregatedDays.length,
        deletedViews: result.deletedViews,
        updatedPosts: result.updatedPosts,
      };
    },
  },
  {
    name: "notificationDispatch",
    budgetMs: 40_000,
    run: async (deadline) => ({ events: await dispatchPending(deadline) }),
  },
  {
    name: "notificationRetry",
    budgetMs: 40_000,
    run: async (deadline) => ({ deliveries: await retryDue(deadline) }),
  },
  {
    name: "notificationDigest",
    budgetMs: 40_000,
    run: async (deadline) => ({ digests: await sendDigests(deadline) }),
  },
  {
    name: "auditRetention",
    budgetMs: 20_000,
    run: async (_deadline, now) => {
      const settings = await prisma.platformSettings.findUnique({
        where: { id: "main" },
        select: { auditRetentionMonths: true },
      });
      const cutoff = new Date(now);
      cutoff.setUTCMonth(cutoff.getUTCMonth() - (settings?.auditRetentionMonths ?? 12));
      const [row] = await prisma.$queryRaw<{ removed: number }[]>`
        SELECT app_private.purge_audit_log(${cutoff}::timestamptz) AS removed`;
      const removed = row?.removed ?? 0;
      // The purge records itself.
      await recordEvent(CRON_ACTOR, {
        action: "system.job_completed",
        targetType: "job",
        targetId: "auditRetention",
        metadata: { removed, cutoff: cutoff.toISOString() },
      });
      return { removed };
    },
  },
];

async function reportFailure(step: string, error: unknown): Promise<void> {
  const name = error instanceof Error ? error.name : "unknown";
  await recordEvent(CRON_ACTOR, {
    action: "system.job_failed",
    outcome: "FAILURE",
    targetType: "job",
    targetId: step,
    reason: name,
  });
  try {
    const eventId = await emitStandalone("system.job_failed", { job: "daily", step });
    await dispatchEvent(eventId);
  } catch (notifyError) {
    console.error(
      "[jobs] failure notification failed:",
      notifyError instanceof Error ? notifyError.name : "unknown",
    );
  }
}

export async function runDailyJobs(
  now: Date = new Date(),
  steps: Step[] = DAILY_STEPS,
): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const step of steps) {
    const started = Date.now();
    try {
      const detail = await step.run(started + step.budgetMs, now);
      results.push({ step: step.name, ok: true, ms: Date.now() - started, detail });
    } catch (error) {
      console.error(`[jobs] ${step.name} failed:`, error instanceof Error ? error.name : "unknown");
      await reportFailure(step.name, error);
      results.push({
        step: step.name,
        ok: false,
        ms: Date.now() - started,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return results;
}
