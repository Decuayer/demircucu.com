/**
 * Lighthouse CI (phase 9, decision 2b): report only. Seven key pages (the blog list and a
 * community post since the community phase), mobile (Lighthouse's default
 * emulation), three runs each; assertions use the median run and are warnings, so the CI step
 * never fails on them. Budgets from the task document: Performance >= 90, Accessibility,
 * Best Practices and SEO >= 95, LCP < 2.5 s, CLS < 0.1. Results stay on disk (.lighthouseci/) and
 * are uploaded as a CI artifact; nothing is sent to an outside service.
 *
 * Run with `npm run lighthouse` (scripts/lighthouse.ts starts the E2E build against the local
 * Supabase stack and writes a summary).
 */
const BASE = process.env.LHCI_BASE_URL ?? "http://localhost:3100";

module.exports = {
  ci: {
    collect: {
      url: [
        `${BASE}/tr`,
        `${BASE}/tr/about`,
        `${BASE}/tr/projects`,
        `${BASE}/tr/projects/sample-project`,
        `${BASE}/tr/blog`,
        `${BASE}/tr/blog/typography-sample`,
        `${BASE}/tr/blog/community-hello`,
      ],
      numberOfRuns: 3,
      settings: {
        // Headless Chrome in CI runs as root without a sandbox.
        chromeFlags: "--headless=new --no-sandbox",
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["warn", { minScore: 0.9, aggregationMethod: "median-run" }],
        "categories:accessibility": ["warn", { minScore: 0.95, aggregationMethod: "median-run" }],
        "categories:best-practices": ["warn", { minScore: 0.95, aggregationMethod: "median-run" }],
        "categories:seo": ["warn", { minScore: 0.95, aggregationMethod: "median-run" }],
        "largest-contentful-paint": [
          "warn",
          { maxNumericValue: 2500, aggregationMethod: "median-run" },
        ],
        "cumulative-layout-shift": [
          "warn",
          { maxNumericValue: 0.1, aggregationMethod: "median-run" },
        ],
      },
    },
    upload: {
      target: "filesystem",
      outputDir: ".lighthouseci/reports",
    },
  },
};
