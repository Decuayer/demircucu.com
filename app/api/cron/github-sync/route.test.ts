// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The daily sync behind the webhook: runs only for the platform's cron secret. */

const openRun = vi.fn();
const runSync = vi.fn();
vi.mock("@/lib/github/runtime", () => ({ openRun, runSync }));

const { GET } = await import("./route");

const call = (authorization?: string) =>
  GET(
    new Request("https://example.test/api/cron/github-sync", {
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "a-long-cron-secret");
  openRun.mockReset().mockResolvedValue({ started: true, runId: "run-9" });
  runSync.mockReset().mockResolvedValue({ repos: 3 });
});

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/github-sync", () => {
  it("is unavailable without a configured secret", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(503);
    expect(openRun).not.toHaveBeenCalled();
  });

  it("rejects a missing or wrong bearer token", async () => {
    for (const header of [undefined, "Bearer wrong", "a-long-cron-secret"]) {
      expect((await call(header)).status, String(header)).toBe(401);
    }
    expect(openRun).not.toHaveBeenCalled();
  });

  it("runs a full sync and reports its run", async () => {
    const response = await call("Bearer a-long-cron-secret");
    expect(await response.json()).toEqual({ ok: true, runId: "run-9" });
    expect(openRun).toHaveBeenCalledWith("CRON", { scope: "all" });
    expect(runSync).toHaveBeenCalledWith("run-9", { scope: "all" });
  });

  it("skips when a sync is already running, and reports a failed one", async () => {
    openRun.mockResolvedValueOnce({ started: false, reason: "running" });
    expect(await (await call("Bearer a-long-cron-secret")).json()).toEqual({
      ok: true,
      skipped: "running",
    });
    runSync.mockResolvedValueOnce(null);
    expect((await (await call("Bearer a-long-cron-secret")).json()).ok).toBe(false);
  });
});
