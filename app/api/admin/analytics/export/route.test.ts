// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminGuardModule, viewer } from "@/tests/helpers/route-admin";

/** CSV export of the analytics dashboard: admin only, never cached, one row per figure. */

vi.mock("@/lib/auth/guards", () => adminGuardModule);
const getAnalyticsOverview = vi.fn();
const getEntityAnalytics = vi.fn();
vi.mock("@/lib/analytics/queries", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAnalyticsOverview,
  getEntityAnalytics,
}));

const { GET } = await import("./route");

const get = (query: string) =>
  GET(new NextRequest(`https://site.test/api/admin/analytics/export?${query}`));

const series = [{ date: "2026-11-01", views: 5, visitors: 3 }];
const breakdowns = { country: [{ value: "TR", views: 4, visitors: 2 }] };

beforeEach(() => {
  viewer.role = "admin";
  getAnalyticsOverview.mockReset().mockResolvedValue({
    series,
    breakdowns,
    top: {
      blog: [
        { entityType: "BLOG", entityKey: "hello", label: 'Say "hi", world', views: 2, visitors: 1 },
      ],
    },
  });
  getEntityAnalytics.mockReset().mockResolvedValue({
    entityKey: "hello",
    label: "Hello",
    views: { value: 9 },
    visitors: { value: 4 },
    series,
    breakdowns,
    from: [{ value: "google.com", views: 1, visitors: 1 }],
  });
});

describe("GET /api/admin/analytics/export", () => {
  it("is only for admins", async () => {
    viewer.role = "anonymous";
    expect((await get("")).status).toBe(401);
    viewer.role = "user";
    expect((await get("")).status).toBe(403);
    expect(getAnalyticsOverview).not.toHaveBeenCalled();
  });

  it("exports the site overview as a private CSV download", async () => {
    const response = await get("range=7d&locale=en");
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="analytics-site-[\d-]+-[\d-]+\.csv"$/,
    );
    expect(getAnalyticsOverview.mock.calls[0]![1]).toBe("en");
    const lines = (await response.text()).trim().split(/\r?\n/);
    expect(lines[0]).toBe("section,key,label,views,visitors");
    expect(lines).toContain("daily,2026-11-01,,5,3");
    expect(lines).toContain('content:blog,hello,"Say ""hi"", world",2,1');
    expect(lines).toContain("country,TR,,4,2");
  });

  it("exports one entity, and rejects an unknown scope or a missing key", async () => {
    const response = await get("scope=blog&key=hello");
    const text = await response.text();
    expect(getEntityAnalytics.mock.calls[0]!.slice(0, 2)).toEqual(["BLOG", "hello"]);
    expect(text).toContain("entity,hello,Hello,9,4");
    expect(text).toContain("from,google.com,,1,1");
    expect((await get("scope=unknown&key=x")).status).toBe(400);
    expect((await get("scope=blog")).status).toBe(400);
    getEntityAnalytics.mockResolvedValueOnce(null);
    expect((await get("scope=blog&key=missing")).status).toBe(404);
  });

  it("exports a static page by its path", async () => {
    getEntityAnalytics.mockResolvedValueOnce(null);
    const page = await get("scope=page&key=/about");
    expect(page.status).toBe(404);
    expect(getEntityAnalytics.mock.calls[0]![0]).toBe("PAGE");
  });
});
