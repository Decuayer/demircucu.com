/**
 * Lighthouse report (phase 9, decision 2b: report only). Starts the E2E build (`npm run
 * e2e:build`) on the local Supabase stack, runs Lighthouse CI on the pages in lighthouserc.cjs,
 * and writes a Markdown table of the median scores to `.lighthouseci/summary.md` (and to the
 * GitHub Actions job summary when it runs there). Never fails on scores: budgets are warnings.
 */
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const DB =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

function supabaseEnv(): Record<string, string> {
  const out = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
  const status = JSON.parse(out.slice(out.indexOf("{"))) as Record<string, string>;
  return {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL!,
    SUPABASE_SERVICE_ROLE_KEY: status.SECRET_KEY!,
  };
}

async function waitFor(url: string, timeoutMs = 120_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`server did not start: ${url}`);
}

interface ManifestEntry {
  url: string;
  isRepresentativeRun: boolean;
  summary: Record<string, number>;
  jsonPath: string;
}

function summary(): string {
  const manifest = JSON.parse(
    readFileSync(join(".lighthouseci", "reports", "manifest.json"), "utf8"),
  ) as ManifestEntry[];
  const rows = manifest
    .filter((entry) => entry.isRepresentativeRun)
    .map((entry) => {
      const lhr = JSON.parse(readFileSync(entry.jsonPath, "utf8")) as {
        audits: Record<string, { numericValue?: number }>;
      };
      const score = (key: string, budget: number) => {
        const value = Math.round((entry.summary[key] ?? 0) * 100);
        return `${value}${value < budget ? " ⚠" : ""}`;
      };
      const lcp = lhr.audits["largest-contentful-paint"]?.numericValue ?? 0;
      const cls = lhr.audits["cumulative-layout-shift"]?.numericValue ?? 0;
      return `| ${new URL(entry.url).pathname} | ${score("performance", 90)} | ${score("accessibility", 95)} | ${score("best-practices", 95)} | ${score("seo", 95)} | ${(lcp / 1000).toFixed(2)} s${lcp > 2500 ? " ⚠" : ""} | ${cls.toFixed(3)}${cls > 0.1 ? " ⚠" : ""} |`;
    });
  return [
    "## Lighthouse (mobile, median of 3 runs; report only)",
    "",
    "| Page | Perf | A11y | Best practices | SEO | LCP | CLS |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...rows,
    "",
    "⚠ below budget (Performance 90, others 95, LCP 2.5 s, CLS 0.1). Local build over HTTP with",
    "robots blocking a non-production site: SEO and Best Practices read lower than in production.",
    "",
  ].join("\n");
}

async function main() {
  const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    stdio: "inherit",
    env: {
      ...process.env,
      ...supabaseEnv(),
      DATABASE_URL: DB,
      DIRECT_URL: DB,
      NEXT_PUBLIC_APP_URL: BASE,
      TZ: "UTC",
    },
  });
  try {
    await waitFor(`${BASE}/tr`);
    // Warm the server's caches first: the first request of a page renders it, and on a shared CI
    // machine that alone moved LCP between 1.2 and 4.3 s across the three runs of one page.
    type Rc = { ci: { collect: { url: string[] } } };
    const rc = (await import("../lighthouserc.cjs")) as Rc | { default: Rc };
    const urls = ("default" in rc ? rc.default : rc).ci.collect.url;
    for (let round = 0; round < 2; round++) {
      for (const url of urls) await fetch(url).then((response) => response.text());
    }
    mkdirSync(".lighthouseci", { recursive: true });
    execFileSync("npx", ["lhci", "collect"], { stdio: "inherit" });
    // Warnings only (lighthouserc.cjs): prints what is below budget, exits 0.
    execFileSync("npx", ["lhci", "assert"], { stdio: "inherit" });
    execFileSync("npx", ["lhci", "upload"], { stdio: "inherit" });
    const markdown = summary();
    writeFileSync(join(".lighthouseci", "summary.md"), markdown);
    console.log(`\n${markdown}`);
    const stepSummary = process.env.GITHUB_STEP_SUMMARY;
    // Appended without checking first: Actions creates the file, and append creates it otherwise.
    if (stepSummary) appendFileSync(stepSummary, markdown);
  } finally {
    server.kill("SIGTERM");
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
