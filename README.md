# demircucu.com

The personal site of Demir Cücü: a bilingual (Turkish and English) portfolio with a blog,
projects synchronised from GitHub, an experience timeline, a skill tree and its own admin panel.

**Live:** [www.demircucu.com](https://www.demircucu.com)

[![CI](https://github.com/Decuayer/demircucu.com/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Decuayer/demircucu.com/actions/workflows/ci.yml)
[![CodeQL](https://github.com/Decuayer/demircucu.com/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/Decuayer/demircucu.com/actions/workflows/codeql.yml)
[![License: MIT for the code](https://img.shields.io/badge/license-MIT%20%28code%29-blue)](LICENSE)
[![Node.js 24](https://img.shields.io/badge/node-24-339933)](.nvmrc)

| Light                                                              | Dark                                                       |
| ------------------------------------------------------------------ | ---------------------------------------------------------- |
| ![Home page, light theme](docs/screenshots/home-light.png)         | ![Home page, dark theme](docs/screenshots/home-dark.png)   |
| ![A project page, light theme](docs/screenshots/project-light.png) | ![A blog post, dark theme](docs/screenshots/blog-dark.png) |

<p align="center">
  <img src="docs/screenshots/home-phone-dark.png" alt="Home page on a phone, dark theme" width="300">
</p>

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Commands](#commands)
- [How the GitHub sync works](#how-the-github-sync-works)
- [Skills and tags](#skills-and-tags)
- [Analytics and privacy](#analytics-and-privacy)
- [Testing](#testing)
- [CI/CD and deployment](#cicd-and-deployment)
- [Security](#security)
- [Contributing](#contributing)
- [License](#license)

## Features

**Public site**

- Turkish and English throughout, under `/tr` and `/en`, with light and dark themes.
- Projects imported from GitHub: the README rendered with code highlighting, Mermaid diagrams and
  mirrored images, attached PDFs in an in-page viewer, languages and topics as tags.
- Blog with a table of contents, reading progress, previous and next posts, share links,
  comments (moderated) and likes for signed-in readers.
- Experience timeline with company logos; the CV can be downloaded in each language from the
  home and about pages.
- Skill tree: every skill links to the projects, experience and posts that use it.
- Contact form, privacy page, Open Graph images, sitemap and structured data.
- Accessibility checked automatically: WCAG 2.2 AA including target size, in both themes, on
  phones and desktops.

**Admin panel** (`/admin`)

- Editors for projects, experience, blog posts and site settings, with a warning before unsaved
  changes are lost.
- Media library: uploads are verified from their bytes, processed and deduplicated; files in use
  cannot be deleted.
- Tag management: tree, aliases, merges, skill flags.
- GitHub sync control: sync now, per repository, recent runs.
- Comments, contact messages and a cookieless analytics dashboard with CSV export.

## Architecture

```mermaid
flowchart LR
  visitor([Browser])
  github[(GitHub)]
  subgraph vercel [Vercel]
    app[Next.js 16 App Router<br/>PPR, use cache, proxy.ts]
    api[Route handlers<br/>beacon, uploads, webhook]
    cron[Vercel Schedules<br/>daily sync and analytics]
  end
  subgraph supabase [Supabase]
    auth[Auth]
    storage[Storage]
    db[(PostgreSQL)]
  end
  visitor --> app
  visitor --> api
  app -- Prisma --> db
  api -- Prisma --> db
  app --> auth
  api --> storage
  github -- webhook --> api
  cron --> api
  api -- GitHub App --> github
```

Public pages are partially prerendered: a static shell, content from tagged `"use cache"`
functions, and viewer-specific parts streamed in. Only the application talks to the database
(row level security with no client grants). The full picture, including the data model and each
flow, is in [docs/architecture.md](docs/architecture.md).

## Tech stack

| Area                 | Technology                                                           |
| -------------------- | -------------------------------------------------------------------- |
| Framework            | Next.js 16 (App Router, Cache Components), React 19, TypeScript      |
| Styling              | Tailwind CSS 4, shadcn/ui on Base UI, Geist                          |
| Internationalisation | next-intl (`tr`, `en`)                                               |
| Database             | PostgreSQL on Supabase, Prisma 7 with `@prisma/adapter-pg`           |
| Auth and files       | Supabase Auth, Supabase Storage, sharp                               |
| Content              | unified (remark, rehype, rehype-sanitize), Shiki, Mermaid, react-pdf |
| Charts               | Recharts                                                             |
| Hosting              | Vercel (functions in `icn1`, Vercel Schedules)                       |
| Testing              | Vitest, Playwright, axe-core, Lighthouse CI                          |
| Quality              | ESLint, Prettier, commitlint, Husky, CodeQL, Dependabot, gitleaks    |

## Repository layout

```
app/
  [locale]/          pages and layouts per language (admin, auth, blog, projects, ...)
  actions/           server actions
  api/               route handlers (analytics beacon, uploads, GitHub webhook, cron jobs)
components/          UI (components/ui: generated shadcn primitives)
lib/                 domain logic: data access, analytics, auth, cache, github, media, tags, ...
messages/            interface text (tr.json, en.json)
prisma/              schema, migrations, seed
e2e/                 Playwright specs
tests/               integration and Supabase test suites
scripts/             operational scripts (database checks, storage, Lighthouse report)
docs/                architecture, testing, security review, GitHub sync, analytics, ...
```

## Getting started

**Requirements:** Node.js 24 (`.nvmrc`), npm, Docker (for the local Supabase stack and the test
database), and the Supabase CLI (installed as a dev dependency, run with `npx supabase`).

```sh
git clone https://github.com/Decuayer/demircucu.com.git
cd demircucu.com
npm ci

# Local Supabase (Auth, Storage, PostgreSQL on port 54322) and the test database (port 54329)
npx supabase start
npm run db:up

cp .env.example .env.local
# Fill in from `npx supabase status`: API URL, publishable key, secret key, and set
#   DATABASE_URL=DIRECT_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres

npx prisma migrate deploy        # schema
npx tsx prisma/seed.ts           # sample content, tags and two profiles
(set -a; . ./.env.local; set +a; npx tsx scripts/ensure-storage-bucket.ts --apply)  # media bucket

npm run dev                      # http://localhost:3000
```

**An admin account:** register at `http://localhost:3000/tr/auth/register`, open the confirmation
e-mail in the local mail catcher (`http://127.0.0.1:54324`), then make the account an admin in
Supabase Studio (`http://127.0.0.1:54323`) with
`UPDATE "Profile" SET role = 'ADMIN' WHERE email = 'you@example.com';`.

The scripts that write to a database refuse anything but a local one unless they are explicitly
pointed at staging (`scripts/assert-local-db.ts`).

### Environment variables

Copy `.env.example` to `.env.local`; it documents every value. Summary:

| Variable                                  | Required          | Purpose                                                                         |
| ----------------------------------------- | ----------------- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`                | yes               | Supabase project URL                                                            |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`    | yes               | Publishable key; the database grants it nothing                                 |
| `SUPABASE_SERVICE_ROLE_KEY`               | yes               | Server-only secret key for storage uploads and deletes                          |
| `DATABASE_URL`                            | yes               | Runtime connection; in production the Supabase transaction pooler (port 6543)   |
| `DIRECT_URL`                              | yes               | Prisma CLI connection (direct or session mode); migrations                      |
| `DATABASE_POOL_MAX`                       | no                | Connections per server instance (default 3)                                     |
| `SHADOW_DATABASE_URL`                     | development       | Shadow database for `prisma migrate dev`                                        |
| `TEST_DATABASE_URL`                       | tests             | Integration test database; must be local                                        |
| `NEXT_PUBLIC_APP_URL`                     | yes (not Preview) | Base URL for metadata and auth e-mail links; Previews derive theirs from Vercel |
| `GITHUB_OWNER`                            | no                | Whose public repositories become projects                                       |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | for the sync      | GitHub App credentials (Metadata and Contents read-only)                        |
| `GITHUB_APP_INSTALLATION_ID`              | no                | Looked up from the owner when empty                                             |
| `GITHUB_WEBHOOK_SECRET`                   | for the webhook   | Verifies `X-Hub-Signature-256`                                                  |
| `GITHUB_TOKEN`                            | no                | Fallback without an App: a read-only fine-grained token                         |
| `CRON_SECRET`                             | in production     | Bearer secret Vercel Schedules send to `/api/cron/*`                            |

## Commands

| Command                                                        | What it does                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------- |
| `npm run dev`                                                  | Development server                                                  |
| `npm run build`, `npm start`                                   | Production build and server                                         |
| `npm run lint`, `npm run typecheck`                            | ESLint (no warnings allowed), TypeScript                            |
| `npm run format`, `npm run format:check`                       | Prettier                                                            |
| `npm test`                                                     | Unit tests                                                          |
| `npm run test:integration`                                     | Integration tests against the local test database                   |
| `npm run test:coverage`                                        | Unit and integration tests with the merged coverage report          |
| `npm run test:supabase`                                        | Row level security and the auth trigger on the local Supabase stack |
| `npm run e2e:prepare && npm run e2e:build && npm run test:e2e` | End-to-end tests on a production build                              |
| `npm run lighthouse`                                           | Lighthouse report for five pages (after `e2e:build`)                |
| `npm run db:up`, `npm run db:down`                             | Start or stop the local test database (Docker)                      |
| `npm run db:migrate`, `npm run db:seed`, `npm run db:reset`    | Migrations and seed, local databases only                           |

## How the GitHub sync works

The owner's public repositories become projects. A GitHub App webhook syncs a repository as soon
as its default branch changes or it is renamed, archived or made public or private; a daily
schedule and a "Sync now" button in the admin cover everything else. Only one run happens at a
time and each is recorded.

For each repository the sync reads the metadata, and when something changed (checked with
`pushed_at` and ETags, so an unchanged day costs one API request) renders the README: GitHub's
sanitising rules, images and PDFs mirrored into Storage, Shiki highlighting, Mermaid diagrams.
Topics and languages become tags. Titles, summaries, the live URL and ordering set in the admin are
never overwritten; a repository that disappears unpublishes its project. Renamed repositories keep
their old URLs as redirects. Details and the GitHub App setup:
[docs/github-sync.md](docs/github-sync.md).

## Skills and tags

Projects, experience and blog posts share one tag table. Tags form a tree whose roots are the
categories, each with a kind (language, framework, library, database, tool, platform, cloud,
concept, domain, topic), an optional translation, an icon and a skill flag. Aliases map spellings
such as `nextjs` or `next-js` to one tag, so GitHub topics and manual tags converge. Tags from
GitHub (topics, languages over 10 %) are maintained by the sync; manual tags belong to the admin.
The skills page shows the tree with how often each skill is used, and every skill has a page
listing where it appears.

## Analytics and privacy

Page views are counted by the site itself, with no third-party service and no cookies or local
storage. Visitors who send Do Not Track or Global Privacy Control are not counted, nor are bots,
prefetches and admins. A visitor is a daily salted hash of IP and user agent; the salt is deleted
after its day, so visits on different days cannot be linked. Paths are stored without query
strings, and referrers and outbound links as host names only. Raw rows are kept for 90 days, daily
aggregates permanently. Details: [docs/analytics.md](docs/analytics.md); the policy for visitors
is on the site's privacy page.

## Testing

| Layer       | Tool                  | Scope                                                                                     |
| ----------- | --------------------- | ----------------------------------------------------------------------------------------- |
| Unit        | Vitest (jsdom, node)  | Domain logic, route handlers, server actions with mocks, components                       |
| Integration | Vitest + PostgreSQL   | Server actions, cache invalidation, rate limits, tag rules, migrations on a real database |
| Supabase    | Vitest + Supabase CLI | Row level security lockdown and the profile trigger                                       |
| End to end  | Playwright            | Chromium in full; WebKit and phones for smoke tests and the accessibility gate on `main`  |
| Performance | Lighthouse CI         | Five key pages, mobile, reported on `main` and nightly                                    |

Coverage is measured over unit and integration tests together; the build fails below the floors
(library code at least 85 % of lines, everything in scope at least 70 %). See
[docs/testing.md](docs/testing.md).

## CI/CD and deployment

- Every change reaches `main` through a pull request. Required checks: lint, format, types and
  Prisma schema; unit tests; integration tests with coverage; a production build against a
  read-only database; Supabase and end-to-end tests with the accessibility gate; dependency
  review; a secret scan; the Vercel Preview. CodeQL blocks new high-severity findings. Squash
  merges only ([docs/branch-protection.md](docs/branch-protection.md)).
- Vercel deploys a Preview for each pull request, where an end-to-end smoke suite runs, and
  Production from `main`. The database region (Seoul) and the function region (`icn1`) match.
- Builds never migrate the database. Migrations are applied separately: staging through its own
  workflow, production by hand after a backup and a dry run.
- End-to-end tests run in two parallel shards. Pull requests run Chromium and the admin suite;
  `main`, a nightly run and pull requests that touch headers, styles, layout or dependencies add
  WebKit, phones and the full accessibility matrix, and a failure there opens an issue. Pull
  requests that only change documentation skip them ([docs/testing.md](docs/testing.md)).
- Dependabot opens grouped weekly updates, each tested like any other change.

## Security

Authorisation is checked on the server for every action and route; input is validated with zod;
rich text is sanitised when saved and when read; uploads are verified from their bytes; sign-in,
registration, comments and the contact form are rate limited; responses carry a Content Security
Policy and the usual hardening headers. The review, with each finding and its fix, is in
[docs/security-review.md](docs/security-review.md).

To report a vulnerability, use GitHub's private reporting ("Report a vulnerability" under the
repository's Security tab) rather than an issue; see [SECURITY.md](SECURITY.md).

## Contributing

This is a personal site, but corrections and suggestions are welcome through issues and pull
requests; see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

The source code is released under the [MIT License](LICENSE). The content (blog posts, project
and experience descriptions, images, logos, the CV and other personal material, including the
screenshots in this repository) is not covered by it: all rights reserved. See [NOTICE](NOTICE).
