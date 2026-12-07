import { execFileSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
// E2E runs target the local Supabase database (auth trigger, RLS), never .env.local values.
const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

/**
 * Local Supabase stack for the server started below. `next start` reads server-only variables
 * and `next.config.ts` (the image optimizer's allowed Storage host) at runtime, so the values used
 * for the build are not enough. Without the URL, `/_next/image` rejects every media image (400)
 * wherever no `.env.local` provides it, as in CI.
 */
function localSupabase(): { url?: string; secretKey?: string } {
  if (process.env.E2E_BASE_URL) return {};
  if (process.env.SUPABASE_TEST_SECRET_KEY) {
    return {
      url: process.env.SUPABASE_TEST_API_URL ?? "http://127.0.0.1:54321",
      secretKey: process.env.SUPABASE_TEST_SECRET_KEY,
    };
  }
  try {
    const out = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
    const status = JSON.parse(out.slice(out.indexOf("{"))) as Record<string, string>;
    return { url: status.API_URL, secretKey: status.SECRET_KEY };
  } catch {
    return {};
  }
}

const supabase = localSupabase();

/**
 * Expects the local Supabase stack (`npm run supabase:start`, migrated and seeded) and a
 * production build made with NEXT_PUBLIC_APP_URL=http://localhost:3100 (`npm run e2e:build`).
 * Browser matrix (WebKit, mobile viewports) and axe are added in later phases.
 */
/** The suite starts its own server against the local Supabase stack (not a Preview run). */
const LOCAL_STACK = !process.env.E2E_BASE_URL;

/**
 * WebKit runs in CI (Ubuntu). Locally only with E2E_WEBKIT=1: Playwright's WebKit build crashes
 * on start (segfault) on some macOS releases (seen on macOS 26.0.1 with Playwright 1.65).
 */
const WEBKIT = !!process.env.CI || process.env.E2E_WEBKIT === "1";

/** Pull request scope (e2e/helpers/scope.ts): no WebKit or phone projects. */
const PR_SCOPE = process.env.E2E_SCOPE === "pr";

/** Specs that also run on WebKit, Pixel 7 and iPhone 14. */
const CROSS_BROWSER_SPECS = [/[\\/]smoke\.spec\.ts$/, /[\\/]a11y-gate\.spec\.ts$/];

/** Specs that use the shared admin session (e2e/helpers/admin-session.ts). */
const ADMIN_SPECS = [
  "a11y-errors",
  "admin-a11y",
  "admin-community",
  "community-flow",
  "admin-cache",
  "admin-header",
  "admin-media",
  "admin-mobile",
  "admin-unsaved",
  "analytics",
  "cv-location",
  "github-project",
  "skills",
].map((name) => new RegExp(`[\\/]${name}\\.spec\\.ts$`));

export default defineConfig({
  testDir: "./e2e",
  // Local Supabase fixtures (admin account) are only needed when the suite starts its own server.
  globalSetup: process.env.E2E_BASE_URL ? undefined : "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Locally at most half the cores (the server under test shares the machine with the browsers);
  // CI runners have four, shared with the server and the Supabase containers.
  workers: process.env.CI ? 3 : "50%",
  // CI also writes a JSON report: scripts/e2e-timing.ts turns it into per-project durations for
  // the job summary.
  reporter: process.env.CI
    ? [["html", { open: "never" }], ["github"], ["json", { outputFile: "test-results/e2e.json" }]]
    : [["list"]],
  use: {
    baseURL: BASE_URL,
    // Vercel Deployment Protection bypass for Preview runs (secret from CI, never committed).
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? {
          "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
          "x-vercel-set-bypass-cookie": "true",
        }
      : undefined,
    // CI retries and traces the retry; locally there are no retries, so keep the trace of a failure
    // (a one-off failure in a parallel run can then still be diagnosed).
    trace: process.env.CI ? "on-first-retry" : "retain-on-failure",
    // The site turns its entrance animations off for reduced motion (app/globals.css): tests see
    // content in its final state (an axe run mid-fade reports false contrast failures).
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: LOCAL_STACK ? ADMIN_SPECS : undefined,
      use: { ...devices["Desktop Chrome"] },
    },
    // Only against the local stack: Preview runs (E2E_BASE_URL) have no local Supabase, and even
    // loading auth.setup.ts would query it (e2e/helpers/supabase.ts).
    ...(LOCAL_STACK
      ? [
          // Signs the E2E admin in once (e2e/auth.setup.ts) for the admin project.
          { name: "setup", testMatch: /auth\.setup\.ts$/ },
          // Other engines and phones (decision 3a): smoke and the accessibility gate only;
          // Chromium on the desktop runs everything.
          ...(
            [
              ["webkit", "Desktop Safari"],
              ["mobile-chrome", "Pixel 7"],
              ["mobile-safari", "iPhone 14"],
            ] as const
          )
            .filter(() => !PR_SCOPE)
            .filter(([, device]) => WEBKIT || devices[device].defaultBrowserType !== "webkit")
            .map(([name, device]) => ({
              name,
              testMatch: CROSS_BROWSER_SPECS,
              use: { ...devices[device] },
            })),
          {
            // Specs with admin pages: heavy (every admin page renders per request, axe over ten
            // pages, uploads, GitHub mocks). At most three run at once, so a fully parallel local
            // run does not starve the server and time them out.
            name: "admin",
            testMatch: ADMIN_SPECS,
            dependencies: ["setup"],
            workers: 3,
            use: { ...devices["Desktop Chrome"] },
          },
        ]
      : []),
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: `${BASE_URL}/tr`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          DATABASE_URL: E2E_DATABASE_URL,
          DIRECT_URL: E2E_DATABASE_URL,
          NEXT_PUBLIC_APP_URL: BASE_URL,
          // Like Vercel: the server renders in UTC while browsers use their own time zone.
          TZ: "UTC",
          NEXT_PUBLIC_SUPABASE_URL: supabase.url ?? "",
          SUPABASE_SERVICE_ROLE_KEY: supabase.secretKey ?? "",
          // Off in the build (scripts/e2e-build.ts), on here: e2e/auth.spec.ts checks the buttons.
          AUTH_GOOGLE_ENABLED: "true",
          AUTH_LINKEDIN_ENABLED: "true",
          AUTH_APPLE_ENABLED: "",
        },
      },
});
