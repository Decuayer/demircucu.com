import { cronGate } from "@/lib/http/cron-auth";
import { runDailyJobs } from "@/lib/jobs/daily";

/**
 * Vercel Schedule, 00:15 UTC (vercel.json; the path keeps its first job's name). Runs the
 * nightly steps: analytics, notification dispatch, retries and digests, audit log retention.
 */
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  const denied = cronGate(request);
  if (denied) return denied;
  const steps = await runDailyJobs(new Date());
  return Response.json({ ok: steps.every((step) => step.ok), steps });
}
