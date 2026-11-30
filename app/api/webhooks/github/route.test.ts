// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The GitHub webhook endpoint: only signed requests start a sync, the sync runs after the
 * response, and events that are not ours are acknowledged without work.
 */

const tasks: (() => Promise<unknown>)[] = [];
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  after: (task: () => Promise<unknown>) => tasks.push(task),
}));

const openRun = vi.fn();
const runSync = vi.fn();
vi.mock("@/lib/github/runtime", () => ({ openRun, runSync }));

const { POST } = await import("./route");

const SECRET = "test-webhook-secret";

function sign(body: string, secret = SECRET) {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
}

function request(event: string, payload: unknown, signature?: string | null) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const headers = new Headers({ "x-github-event": event, "content-type": "application/json" });
  const value = signature === undefined ? sign(body) : signature;
  if (value !== null) headers.set("x-hub-signature-256", value);
  return new Request("https://example.test/api/webhooks/github", {
    method: "POST",
    headers,
    body,
  });
}

const push = (owner: string, ref = "refs/heads/main") => ({
  ref,
  repository: {
    id: 42,
    full_name: `${owner}/site`,
    default_branch: "main",
    owner: { login: owner },
  },
});

beforeEach(() => {
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("GITHUB_OWNER", "someone");
  tasks.length = 0;
  openRun.mockReset().mockResolvedValue({ started: true, runId: "run-1" });
  runSync.mockReset().mockResolvedValue({});
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/github", () => {
  it("is unavailable until a secret is configured", async () => {
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", "");
    expect((await POST(request("push", push("someone")))).status).toBe(503);
  });

  it("rejects a missing, wrong-secret or tampered signature without doing anything", async () => {
    const body = JSON.stringify(push("someone"));
    for (const signature of [null, sign(body, "other-secret"), "sha256=00", sign(`${body} `)]) {
      const response = await POST(request("push", body, signature));
      expect(response.status, String(signature)).toBe(401);
    }
    expect(tasks).toHaveLength(0);
  });

  it("refuses an oversized body before reading it", async () => {
    const req = request("push", push("someone"));
    const big = new Request(req, {
      headers: new Headers([...req.headers, ["content-length", String(6 * 1024 * 1024)]]),
    });
    expect((await POST(big)).status).toBe(413);
  });

  it("answers a signed ping", async () => {
    const response = await POST(request("ping", { zen: "hi" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, event: "ping" });
  });

  it("rejects a signed body that is not JSON", async () => {
    expect((await POST(request("push", "not json"))).status).toBe(400);
  });

  it("acknowledges events it does not act on", async () => {
    for (const payload of [push("someone", "refs/heads/feature"), push("stranger")]) {
      const response = await POST(request("push", payload));
      expect(response.status).toBe(202);
      expect((await response.json()).ignored).toBeTruthy();
    }
    expect(tasks).toHaveLength(0);
  });

  it("queues a repository sync for a push to the owner's default branch, run after the response", async () => {
    const response = await POST(request("push", push("someone")));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true, queued: 1 });
    expect(openRun).not.toHaveBeenCalled();

    await tasks[0]!();
    const syncRequest = { scope: "repo", fullName: "someone/site", repoId: 42 };
    expect(openRun).toHaveBeenCalledWith("WEBHOOK", syncRequest);
    expect(runSync).toHaveBeenCalledWith("run-1", syncRequest);
  });

  it("does not sync when another run holds the lock", async () => {
    openRun.mockResolvedValue({ started: false, reason: "running" });
    await POST(request("push", push("someone")));
    await tasks[0]!();
    expect(runSync).not.toHaveBeenCalled();
  });

  it("queues a full sync when the app is installed", async () => {
    const response = await POST(request("installation", { action: "created" }));
    expect(await response.json()).toEqual({ ok: true, queued: 1 });
    await tasks[0]!();
    expect(openRun).toHaveBeenCalledWith("WEBHOOK", { scope: "all" });
  });
});
