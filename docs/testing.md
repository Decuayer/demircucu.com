# Testing

How the site is tested and what CI enforces. Decisions are from phase 9 (2026-11-29).

## Layers

| Layer       | Command                    | What it covers                                                                                      |
| ----------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Unit        | `npm run test:unit`        | `**/*.test.{ts,tsx}` in jsdom (route handlers opt into `node`): pure logic, actions with mocks, UI. |
| Integration | `npm run test:integration` | `tests/integration/*.int.test.ts` against a real PostgreSQL (`TEST_DATABASE_URL`), files in series. |
| Supabase    | `npm run test:supabase`    | RLS and the auth trigger on the local Supabase stack.                                               |
| E2E         | `npm run test:e2e`         | Playwright on a production build with the local Supabase stack (see below).                         |
| Lighthouse  | `npm run lighthouse`       | Five pages, mobile, median of three runs. Report only (decision 2b).                                |

## Coverage (decision 1a)

`npm run test:coverage` runs the unit and integration tests together and measures one merged
report. It needs the integration database (the default `TEST_DATABASE_URL`, or the CI service).

**Scope** (`vitest.config.mts`):

- included: `lib/**`, `components/**`, `app/actions/**`, every route handler (`app/**/route.ts`);
- left out: pages, layouts, metadata images and other `app/` files, `"use client"` components
  (found by their directive when the config loads), `components/ui/**` (generated shadcn
  primitives), `lib/generated/**`. These are exercised by E2E in real browsers, where jsdom
  numbers would be noise.

**Targets:** `lib/**` at least 85 % of lines, the whole scope at least 70 %. The thresholds in
the config are a ratchet above the targets: CI fails when coverage drops under them; a local run
raises them when coverage improves.

**Before pushing**, after the last code change:

```sh
npm run test:coverage          # raises the floors in vitest.config.mts if coverage went up
CI=1 npm run test:coverage     # must pass exactly as CI runs it
```

Commit the updated thresholds with the change. CI runs coverage in the "Integration tests" job
(where the database is), writes a summary to the job page and uploads the HTML report as the
`coverage` artifact; the "Unit tests" job runs the unit tests alone.

Tests should check behaviour a user or caller depends on (status codes, redirects, what is
stored, what is refused), not implementation details, so they survive refactoring.

## E2E projects (decision 3a)

- `chromium`: the full suite. `admin` (depends on `setup`, shared admin session) runs the admin
  specs; both exist only against the local stack.
- `webkit`, `mobile-chrome`, `mobile-safari`: smoke and the accessibility gate. WebKit runs in CI,
  locally only with `E2E_WEBKIT=1` (Playwright's WebKit crashes on macOS 26.0.1).
- Accessibility gate: WCAG 2.0–2.2 A/AA plus target size on public, account and admin pages, both
  themes, phone and desktop widths (`e2e/a11y-gate.spec.ts`, `e2e/admin-a11y.spec.ts`).

## CI E2E scope

The E2E suite runs in two parallel shards (`E2E (shard 1/2)`, `E2E (shard 2/2)`, 3 workers each);
the required check `Supabase (RLS, auth trigger) and E2E` is a small job that combines their
results. The job `E2E scope` decides what a run covers:

| Run                                                       | Scope                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Pull request                                              | `E2E_SCOPE=pr`: Chromium and admin projects; admin accessibility in the light theme at 1440 px |
| Pull request labelled `full-e2e`, or touching risky files | Full: adds WebKit, Pixel 7, iPhone 14 and the full admin accessibility matrix                  |
| Push to `main`, nightly (02:00 UTC), manual run           | Full, plus Lighthouse (report only)                                                            |
| Pull request changing only documentation                  | E2E shards skipped; the required check reports success                                         |

- **Risky files** (their effect on other engines would not show in Chromium): `next.config.ts`,
  `proxy.ts`, `lib/security/**`, `app/globals.css`, `postcss.config.mjs` (Tailwind),
  `package.json`, `package-lock.json`, `app/[locale]/layout.tsx`, `components/layout/**`,
  `components/theme/**`, and the E2E setup: `playwright.config.ts`, `.github/workflows/ci.yml`,
  `e2e/smoke.spec.ts`, `e2e/a11y-gate.spec.ts`, `e2e/helpers/**`.
- **Documentation**: `docs/**`, any `*.md`, `LICENSE`, `NOTICE`, `.github/ISSUE_TEMPLATE/**`.
- Adding or removing the `full-e2e` label re-runs CI with the other scope.
- A failure of the full matrix on `main` or nightly opens one issue labelled `e2e-main` with the
  failed tests; later failures comment on it, and the next passing full run closes it.
- Each shard writes per-project timing to its job summary; `E2E report` combines both
  (`scripts/e2e-timing.ts`).
- Browsers: pull requests install Chromium only, without apt (the runner image already has its
  system libraries). The full scope installs WebKit's system packages through apt; the downloaded
  packages are cached per runner image, and a run that takes over ten minutes is retried once on
  `archive.ubuntu.com` (the runner's Azure mirror once delivered 152 MB at 90 kB/s).
