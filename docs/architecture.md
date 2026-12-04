# Architecture

How demircucu.com is put together: the moving parts, the data model and the main flows. Details
live in the topic documents linked from each section.

## Overview

A bilingual (Turkish, English) personal site with a blog, projects fed from GitHub, an experience
timeline, a skill tree and an admin panel. One Next.js application on Vercel; Supabase provides
authentication, file storage and the PostgreSQL database, which the application reaches through
Prisma.

```mermaid
flowchart LR
  visitor([Visitor / admin browser])
  github[(GitHub<br/>repositories)]

  subgraph vercel [Vercel, region icn1]
    proxy[proxy.ts<br/>session refresh, locale]
    app[Next.js 16 App Router<br/>PPR + use cache]
    api[Route handlers<br/>/api/e, /api/upload,<br/>/api/webhooks/github]
    cron[Vercel Schedules<br/>github-sync 03:00, analytics 00:15]
  end

  subgraph supabase [Supabase, Seoul]
    auth[Auth]
    storage[Storage<br/>bucket media]
    db[(PostgreSQL)]
  end

  visitor --> proxy --> app
  visitor -- beacons, uploads --> api
  app -- Prisma, transaction pooler --> db
  api -- Prisma --> db
  proxy -- refresh tokens --> auth
  app -- session --> auth
  api -- signed uploads, mirror --> storage
  visitor -- public files --> storage
  github -- webhook --> api
  cron -- Bearer CRON_SECRET --> api
  api -- GitHub App API --> github
```

| Layer          | Choice                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Framework      | Next.js 16 (App Router, `cacheComponents` with Partial Prerendering, `proxy.ts`), React 19                  |
| Language, i18n | TypeScript; next-intl with `tr` (default) and `en` under `/[locale]`                                        |
| Styling        | Tailwind CSS 4, shadcn/ui on Base UI, Geist fonts, light and dark themes                                    |
| Data           | PostgreSQL (Supabase), Prisma 7 with `@prisma/adapter-pg`                                                   |
| Auth           | Supabase Auth (e-mail and password), cookies via `@supabase/ssr`                                            |
| Files          | Supabase Storage, one public bucket `media`; images processed with sharp                                    |
| E-mail         | Resend: Supabase Auth over custom SMTP, app notices through `lib/email` (`docs/email.md`)                   |
| Hosting        | Vercel (Hobby), functions in `icn1` next to the Seoul database; Vercel Schedules for nightly jobs           |
| Tests          | Vitest (unit, integration, Supabase), Playwright (E2E, accessibility), Lighthouse CI; see `docs/testing.md` |

## Source layout

| Path             | Contents                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `app/[locale]/`  | Pages and layouts per locale; `admin/` and `profile/` are per-request, everything else PPR   |
| `app/actions/`   | Server actions (admin content, auth, comments and likes, contact, media, tags, GitHub sync)  |
| `app/api/`       | Route handlers: analytics beacon, uploads, GitHub webhook, cron jobs, analytics CSV export   |
| `components/`    | UI; `components/ui/` holds the generated shadcn primitives                                   |
| `lib/data/`      | Server-only reads, cached with `"use cache"` and tags                                        |
| `lib/`           | Domain logic by area: `analytics`, `auth`, `cache`, `github`, `media`, `tags`, `validation`… |
| `prisma/`        | Schema, migrations, seed                                                                     |
| `messages/`      | Interface text (`tr.json`, `en.json`)                                                        |
| `e2e/`, `tests/` | Playwright specs; integration and Supabase test suites and helpers                           |
| `scripts/`       | Operational scripts (database checks, tag migration, Lighthouse report)                      |

## Data model

Content has a Turkish and an English column per text field (`titleTr`, `titleEn`, …). Every
reference to an uploaded file is a foreign key to `MediaFile.path` (`onDelete: Restrict`), so a
file in use cannot be deleted and broken images cannot be stored.

```mermaid
erDiagram
  Profile ||--o{ Comment : writes
  Profile ||--o{ Like : gives
  BlogPost ||--o{ Comment : has
  BlogPost ||--o{ Like : has
  BlogPost ||--o{ BlogPostTag : tagged
  Project ||--o{ ProjectTag : tagged
  Experience ||--o{ ExperienceTag : tagged
  Tag ||--o{ BlogPostTag : ""
  Tag ||--o{ ProjectTag : ""
  Tag ||--o{ ExperienceTag : ""
  Tag ||--o{ TagAlias : "known as"
  Tag ||--o{ Tag : "parent of"
  Project ||--o{ ProjectDocument : attaches
  Project ||--o{ ProjectSlugHistory : "redirects from"
  MediaFile ||--o{ ProjectDocument : "file of"
  MediaFile ||--o{ MediaUsage : "used by"
  MediaFile |o--o{ Project : logo
  MediaFile |o--o{ Experience : logo
  MediaFile |o--o{ BlogPost : cover
  MediaFile |o--o{ SiteSettings : "photo, favicon, CVs"
  PageView ||--o{ OutboundClick : "click on"
```

| Area             | Models                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Accounts         | `Profile` (one per Supabase user, created and mirrored by triggers on `auth.users`; `role` USER, MODERATOR or ADMIN; username, ban) |
| Content          | `BlogPost`, `Project`, `Experience`, `SiteSettings` (single row: hero, about, contact, CVs)                                         |
| Tags and skills  | `Tag` (tree via `parentId`, `kind`, `isSkill`), `TagAlias`, `ProjectTag` / `ExperienceTag` / `BlogPostTag`                          |
| GitHub           | `ProjectDocument`, `ProjectSlugHistory`, `GithubSyncSettings`, `GithubSyncRun`, `GithubEtag`                                        |
| Interaction      | `Comment` (moderated: `hidden`), `Like`, `ContactMessage` (archivable)                                                              |
| Community blog   | `BlogPost` (`kind`, `language`, `status`), `BlogPostRevision`, `UsageCounter`, `PlatformSettings` (`docs/community-blog.md`)        |
| Notifications    | `NotificationEvent` (outbox), `Notification`, `NotificationDelivery`, preference overrides, `NotificationChannelConfig`             |
| Audit            | `AuditLog`, append-only (`docs/audit-log.md`)                                                                                       |
| Media            | `MediaFile` (path is the key; ADMIN or USER scope with an owner), `MediaUsage` (where a file appears in rich text)                  |
| Analytics        | `PageView`, `OutboundClick` (raw, 90 days), `DailyStat` (aggregates), `AnalyticsSalt` (daily)                                       |
| Abuse protection | `RateLimitBucket`                                                                                                                   |

**Access.** Only the application talks to the database, as the table owner through Prisma. Every
table in `public` has row level security enabled without policies, and the Supabase client roles
(`anon`, `authenticated`) have no privileges, so the publishable key can read or write nothing
(`docs/security-review.md`, S1; an integration test fails for any new table without RLS).

**Connections.** Runtime traffic goes through Supabase's transaction pooler (port 6543) with at
most 3 connections per function instance (`lib/db/pool-config.ts`); migrations use a direct or
session connection. `next build` reads content for prerendering through a client that refuses
writes (`lib/db/build-guard.ts`).

## Rendering and caching

```mermaid
sequenceDiagram
  participant B as Browser
  participant P as proxy.ts
  participant R as Page (PPR)
  participant C as use cache (tags)
  participant D as PostgreSQL
  B->>P: GET /tr/blog/slug
  P->>P: refresh Supabase session only if an auth cookie exists
  P->>R: locale resolved
  R-->>B: static shell (prerendered)
  R->>C: getPost(slug)
  C->>D: on a cache miss
  C-->>R: cached content
  R-->>B: streamed content and viewer-specific parts (likes, session)
  Note over C: admin mutations call updateTag(...) from lib/cache/tags.ts
```

- Public pages are partially prerendered: the shell is static, content comes from `"use cache"`
  functions in `lib/data/` tagged per entity (`posts`, `post:<slug>`, `projects`, `settings`, …),
  and viewer-specific parts (session, likes) stream in under `Suspense`.
- Mutations invalidate through one map, `lib/cache/tags.ts`; tags never contain the locale, so one
  change refreshes both languages.
- Admin and profile pages render per request.
- Images: Next image optimisation in front of the public bucket; uploaded and mirrored images are
  stored already resized and re-encoded in their own format (SVG rasterised to PNG), with a blur
  placeholder.

## Authentication and authorisation

- `proxy.ts` refreshes the Supabase session on requests that carry an auth cookie (anonymous
  visitors never wait on Auth), redirects anonymous visitors away from `/admin` and `/profile`,
  and handles locale detection.
- The security boundary is on the server: `requireAdmin()` / `requireUser()`
  (`lib/auth/guards.ts`) in every server action and route handler, with page variants that
  redirect. One `getUser` per request (`lib/auth/session.ts`).
- Server actions validate input with zod (`lib/validation/`) and return error codes; the client
  translates them. Route handlers that change state check the `Origin` (`lib/http/same-origin.ts`),
  a signature (GitHub webhook) or a bearer secret (cron).
- Sign-in, registration, password reset, contact, comments, likes and analytics beacons are rate
  limited in Postgres (`lib/rate-limit/`). Rich text is sanitised when it is saved and again when
  it is read (`lib/sanitize/html.ts`).
- Response headers: an allow-list Content Security Policy without nonces (the prerendered shell
  exists before any request), HSTS and the usual hardening headers (`lib/security/headers.ts`);
  only the pdf.js worker may compile WebAssembly.

Detail: `docs/security-review.md`.

## GitHub sync

```mermaid
flowchart LR
  hook[Webhook<br/>signed, 202 then after] --> run
  cronj[Daily schedule<br/>Bearer secret] --> run
  admin[Admin: Sync now] --> run
  run[openRun: one run at a time,<br/>GithubSyncRun] --> sync[runSync]
  sync --> list[Repository list<br/>1 request per 100]
  sync --> changed{pushed_at changed?<br/>ETag 304?}
  changed -- yes --> readme[README: remark, sanitize,<br/>mirror images, Shiki, Mermaid]
  changed -- yes --> docs[Documents: PDFs mirrored]
  readme --> store[(Project.readmeHtml)]
  docs --> media[(Storage + MediaFile)]
  sync --> tags[Topics and languages to tags]
  sync --> cache[updateTag: projects, project:slug]
```

Public repositories of the owner become projects (drafts on the first import). Admin overrides
(titles, summaries, live URL, order) are never overwritten; a repository that disappears
unpublishes its project. Unchanged repositories cost no API calls beyond the list. Detail:
`docs/github-sync.md`.

## Media

```mermaid
sequenceDiagram
  participant A as Admin browser
  participant S as POST /api/upload/sign
  participant St as Storage (incoming/)
  participant U as POST /api/upload
  participant D as MediaFile
  A->>S: type and size (same origin, admin)
  S-->>A: one-time signed URL for incoming/<uuid>
  A->>St: PUT file (no function body limit)
  A->>U: incoming path, folder, name
  U->>St: download and check bytes (type from content)
  U->>St: store processed file under a content-hash name
  U->>D: create MediaFile
  U->>St: delete incoming object (always)
```

Uploads never trust the declared type: the server detects it from the bytes, re-encodes images
(SVG is rasterised) and stores files under a hash of their content. Abandoned incoming objects are
removed after a day. Files from GitHub READMEs take the same processing through the mirror.

## Analytics

Cookieless, self-hosted page views (no third-party service):

```mermaid
flowchart LR
  tracker[Tracker in the layout<br/>skips DNT/GPC, admin, auth] -- POST /api/e --> endpoint[Same origin, schema,<br/>bot and prefetch filter]
  endpoint -- after --> record[(PageView, OutboundClick)]
  nightly[Schedule 00:15 UTC] --> agg[Aggregate finished days]
  agg --> daily[(DailyStat)]
  agg --> purge[Delete raw rows over 90 days,<br/>old salts]
  dash[Admin dashboard and CSV] --> daily
  dash --> record
```

Visitors are counted with a daily salted hash of IP and user agent; the salt is deleted after its
day, so visits on different days cannot be linked. Paths are stored without query strings, and
referrers and outbound links as hosts only. Detail: `docs/analytics.md`.

## Delivery

- Every change goes through a pull request; `main` is protected by a ruleset with required checks
  (lint and types, unit, integration with merged coverage, build against a read-only database,
  Supabase and E2E across Chromium, WebKit and phones with an accessibility gate, dependency
  review, secret scan, CodeQL) and squash merges only (`docs/branch-protection.md`).
- Vercel builds a Preview for every pull request (E2E smoke suite against it) and Production from
  `main`.
- Database migrations are never run by the build. Staging has its own workflow
  (`staging-migrate.yml`); production migrations are applied by hand after a backup and a dry run
  (`docs/progress.md`, section 6).
- Dependabot proposes grouped weekly updates; Lighthouse reports on five pages run with every CI
  build.
