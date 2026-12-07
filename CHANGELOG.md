# Changelog

Notable changes to demircucu.com. The site is deployed continuously from `main` and has no
version numbers, so entries are grouped by phase of the 2026 overhaul, newest first, with their
pull requests. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased: community phase 4, verification

### Fixed

- Google and LinkedIn sign-in buttons on login and register. The flags and the server action
  existed, but no page rendered the buttons. The flags are read per request in a dynamic hole of
  the prerendered pages, so a flag change needs a redeploy but no rebuild. `/<locale>/login` and
  `/<locale>/register` redirect to the auth pages.

### Added

- Acceptance E2E across accounts: onboarding redirect, write → submit → approve → /blog, live post
  unchanged until a revision is approved, quota and ban refusals, auth pages in both languages.
- Lighthouse measures the blog list and a community post; before/after in
  docs/performance-report.md. Final report: docs/community-report.md.

### Fixed

- The prefetched sign-in form no longer pulls zod into every page (password numbers moved to
  `lib/validation/password-rules.ts`).
- Pages carry only the public message namespaces; admin, account and onboarding provide the rest.
- Community posts: hreflang only on the post's own language page; the sitemap lists them under
  that language only.
- The comment box has an accessible name.

## Unreleased: community phase 3d, admin screens

### Added

- Users: server-side search, filters, sort and pages; a user's page with profile edit, ban and
  unban, role, quota, posts, comments, audit timeline and deletion.
- Review queue for community posts and revisions with a word diff against the live version and
  decisions with a note to the author.
- Comment and message moderation with server-side search and bulk actions.
- Notification centre: the bell with the unread count, the list, the preference matrix, SMS and
  WhatsApp settings with test and switch, and the delivery log with retry.
- Audit log viewer with filters.

### Changed

- The admin menu shows only the sections the role may open; moderators start at the review
  queue.
- `diff` is a direct dependency (it was in the lockfile already).

## Unreleased: community phase 3c, community editor and public blog

### Added

- My posts: posts by status with the editors' notes and quota meters; submit, withdraw and
  delete from the list.
- Community editor: restricted TipTap content, own images with required alternative text, cover,
  existing tags, preview, word count, autosave with a status line, unsaved-changes warning, a
  submission checklist, revisions of published posts, a first-use tour and a writing guide.
- Public blog: community bylines (public name only) and language badges, source and author
  filters, `lang` on single-language posts, canonical / hreflang to the post's language and the
  community author in `BlogPosting`.

### Changed

- Public post data leaves out review fields and the editor document.

## Unreleased: community phase 3b, onboarding and profile settings

### Added

- Onboarding page: username with a live availability check, name (prefilled from the provider),
  public name preference with a preview. Signed-in users without finished onboarding are sent
  there on page loads; comments and likes require it on the server.
- Profile settings as sections with their own routes: profile (photo, name, public name, bio,
  username with cooldown), account (email, password, linked accounts), my activity,
  notifications (review emails), security (sign out other sessions), danger zone (delete
  account). Identity card on top; side menu on wide screens, tabs on phones.
- `getPublicDisplayName`: one rule for the public name on comments, the header menu and admin
  lists; the full name is not sent to the browser when the user chose the username.

### Changed

- `/profile/likes` redirects to `/profile/activity` (308).

## Unreleased: community phase 3a, auth forms and language switch

### Changed

- The language control is a sliding TR / EN switch (a radio group: two named options, arrow
  keys, visible focus, no animation under reduced motion, fixed size). It keeps the path, query
  and hash.
- Auth forms: placeholders in both languages on every field, field errors translated and tied to
  their fields, consistent terms (sentence case; "email" in English).

### Added

- Tests: tr.json and en.json have the same keys and message arguments; every auth form field has a
  label, a placeholder and the right autocomplete in both languages.

## Unreleased: community phase 2f, notifications

### Added

- Notification engine: typed event catalog, outbox written in the mutation's transaction,
  dispatcher with per-recipient preferences, in-app notifications with grouping, deliveries with
  idempotency keys, retries with backoff and a manual retry, daily e-mail digests, quiet hours.
- Channels behind one interface: in-app, e-mail (Resend), SMS and WhatsApp (Twilio adapter,
  off until configured and verified); credentials encrypted with AES-256-GCM bound to channel and
  version, key rotation script.
- Events from contact messages, comments, community posts and reviews, user management, failed
  admin sign-ins, quotas, the GitHub sync and the nightly job.

### Changed

- The nightly schedule runs isolated, time-budgeted steps (analytics, dispatch, retries, digest,
  audit log retention); a failing step is reported and the others run.
- The contact message e-mail goes through the notification engine.

## Unreleased: community phase 2e, user management and moderation

### Added

- User management services: search, filters and pages; user detail with the audit timeline;
  bans in the app and Supabase Auth together; role changes; profile edits; account deletion
  with anonymisation or removal of posts; the last admin and self-bans are protected.
- Comment and message search (case-insensitive, wildcards escaped) with filters and pages; bulk
  hide, show, delete, mark read, archive, each audited.

## Unreleased: community phase 2d, community posts

### Added

- Community post service: drafts, submission, review (approve, request changes, reject, archive,
  republish) and revisions of published posts that change the live post only when approved; one
  state machine for every transition.
- Content as a TipTap document validated against an allow-list, rendered and sanitised on the
  server (`@tiptap/static-renderer`), users' links nofollow and ugc.
- Ownership checks on every operation, submission quotas under a per-user lock, the pending
  items limit, autosave interval, audit records for each step.

## Unreleased: community phase 2c, users' images

### Added

- Users' image uploads and images from a URL: magic-byte check (no SVG), a 40 MP limit against
  decompression bombs (admin uploads too), WebP at most 2000 px without metadata, storage under
  `user-content/<userId>/`.
- SSRF guard for server-side downloads: public addresses only, checked at connect time, at most
  three re-checked redirects, timeouts and a byte limit.
- Quotas under a per-user lock (daily count and bytes, total storage, per file); provider avatars
  imported into our storage; admin clean-up of unused user images.

### Changed

- Media isolation: deduplication per owner, users see only their own files, the admin editor's
  picker shows the admin library only.

## Unreleased: community phase 2b, sign-in and onboarding services

### Added

- Social sign-in (Google, LinkedIn OIDC, Apple), each behind its own server flag
  (`AUTH_GOOGLE_ENABLED`, `AUTH_LINKEDIN_ENABLED`, `AUTH_APPLE_ENABLED`, off by default), linking and
  unlinking providers (never the last one), profile repair in the callback.
- Onboarding and username services: confirmation without cooldown, 30-day cooldown for later
  changes (admins may skip it), case-insensitive uniqueness, live availability endpoint.
- Supabase auth error codes mapped to translated messages; audit records for sign-in events.

## Unreleased: community phase 2a, permissions and audit log

### Added

- Permission map with a moderator role (`lib/auth/permissions.ts`); every server action, route
  handler and admin read checks a permission, the ban, and (where asked) onboarding and e-mail
  confirmation, on every call.
- Audit records for every admin and moderator action, written in the same transaction, with
  central redaction; sampled records of denied access; a request id from the proxy.
- Username impersonation protection (protected words and the owner's name, also with look-alike
  digits).
- `docs/manual-steps.md`: panel settings the owner applies in one go.

## Unreleased: community phase 1, database

### Added

- Schema for accounts, the community blog, notifications and the audit log in seven named,
  additive migrations: usernames and display-name preference, moderator role, bans, mirrored
  sign-in data; post kind, language, review status and revisions; per-owner media; daily quota
  counters and editable limits; notification outbox, deliveries, preferences and encrypted
  channel configuration; an append-only audit log (`docs/community-blog.md`, `docs/audit-log.md`).
- `scripts/backfill-usernames.ts`: proposes a username for every existing profile (dry run by
  default; the per-user plan goes to `.local/`).

### Changed

- Public blog reads filter on the post status; the legacy `published` flag is kept in sync by a
  trigger until it is dropped.
- Auth triggers mirror confirmation time, last sign-in and providers into the profile and never
  block a sign-up or a sign-in.

## Unreleased: Phase 10, documentation

### Added

- Architecture document with the data model and the main flows (#55).
- README, license (MIT for the code) with a NOTICE that the content is all rights reserved,
  security policy, contributing guide and this changelog; the final report (`docs/final-report.md`).

### Changed

- Pull request E2E in two shards with a pull request scope (about 4.6 instead of 13.4
  minutes); WebKit, phones and the full accessibility matrix on `main`, nightly and for risky
  changes; Lighthouse on `main` and nightly (#63).
- Dependency updates held where they do not fit: TypeScript 7 and ESLint 10 until
  typescript-eslint and eslint-config-next support them, `ua-parser-js` 2 (AGPL-3.0); the unused
  `uuid` package removed (#52, #59).

### Fixed

- Transactional e-mail through Resend: Supabase Auth's confirmation and password reset e-mails
  move from the built-in service, which only delivers to the Supabase team, to Resend over SMTP
  (panel setup in `docs/email.md`); the admins get an e-mail for each contact message.
- Header controls and the admin phone menu are disabled until the page is interactive, so an
  early tap is not lost (#53, #54).
- The `minimatch` advisory, through `shadcn` 4.23.1 (#52).

## Phase 9: CI/CD and quality gates (2026-11-29 to 2026-11-30)

### Added

- Accessibility gate on every build: WCAG 2.2 AA including target size, both themes, phone and
  desktop, Chromium, WebKit and phone browsers (#38).
- Lighthouse report on five pages in CI (#40).
- Merged unit and integration coverage with floors (library code 85 %, overall 70 %) and tests
  for every route handler (#41).
- CodeQL, dependency review, a gitleaks secret scan, Dependabot, issue and pull request templates
  and CODEOWNERS (#42); the ruleset protecting `main` documented (#50).

### Changed

- Project cards with covers and a single link; project pages hide zero counts (#33).
- Page titles without repeated pills, a footer link to experience, empty states (#35).
- Admin header without the site menu; admin and profile texts translated (#36).
- Faster, more stable end-to-end tests: shared admin session, event-based waits (#37, #60).
- Geist shown only when it is ready, so a late font never reflows the page (#40).

### Fixed

- Forms are disabled until the page is interactive: submitted earlier, the contact and password
  forms put their fields in the address bar (#39).
- `/favicon.ico` and other paths with a dot returned 500 instead of 404 (#40).
- The pdf.js worker alone may compile WebAssembly; the rest of the site may not (#34).
- Two CodeQL findings in build tooling; coverage no longer depends on chance (#51).

## Phase 8: design audit (2026-11-25 to 2026-11-28)

### Added

- Design audit with screenshots of every page (#18).
- CV download per language and experience locations (#20).
- Page metadata, Open Graph images, robots rules and structured data (#26).
- Blog table of contents, reading progress, previous and next posts and share links (#29).
- Warning before leaving an admin form with unsaved changes (#30).
- Admin menu in a sheet on phones (#25).

### Changed

- Light and dark theme tokens with checked contrast, heading order (#22).
- Home page redesign: introduction, project covers, featured skills (#23).
- Experience timeline with durations, locations and summaries (#27).
- Type scale, 4/8 px spacing and shared article styles (#28).
- Analytics beacon moved to `/api/e`, a path ad blockers do not match (#24).

### Fixed

- Accessible names, localised 404 and error pages, an admin hydration error (#19).

## Phase 7: analytics (2026-11-25)

### Added

- Cookieless, self-hosted analytics: page views, reading time and scroll depth, outbound clicks;
  nightly aggregation; admin dashboard with CSV export (#16).

### Changed

- Nightly jobs run on Vercel Schedules (#17).

## Phase 6: images and performance (2026-11-25)

### Changed

- Uploaded and mirrored images are resized and re-encoded with blur placeholders; served through
  Next image optimisation; faster pages (#14).

## Phase 5: GitHub integration (2026-11-24 to 2026-11-25)

### Added

- Projects synchronised from GitHub through a GitHub App: webhook, daily schedule and admin
  control; README rendering with sanitising, Shiki and Mermaid; mirrored images; PDF documents
  with an in-page viewer (#10).

### Fixed

- PDF viewer on Safari; time-zone-safe dates (#11, #12).

## Phase 4: tags and skills (2026-11-24)

### Added

- One tag system for projects, experience and posts: tree, aliases, skill flags, skill pages;
  existing tags migrated (#8).

### Fixed

- Company logos on experience pages (#9).

## Phase 3: data model (2026-11-24)

### Changed

- Bilingual columns, media references as foreign keys to the media library, analytics tables;
  applied in an expand and a contract migration (#5, #6).

## Phase 2: security and authentication (2026-11-24)

### Added

- Supabase Auth with registration, password reset and e-mail confirmation; profiles created by a
  database trigger (#3).
- Rate limits for sign-in, registration, comments and contact; comment moderation (#3).
- Content Security Policy and hardening headers (#3).

### Security

- Row level security on every table with no grants to the client roles; server-side
  authorisation on every action; validated input; sanitised rich text (#3).

### Changed

- Cache Components with Partial Prerendering and tagged caches (#3).

## Phase 0 and 1: groundwork (2026-11-23 to 2026-11-24)

### Added

- Test infrastructure (Vitest, Playwright), CI, lint and format rules, a baseline migration (#1).

### Fixed

- Database connections bounded for serverless after a connection exhaustion incident (#2).

## Before the overhaul (2026-04-29 to 2026-11)

The first version of the site: Next.js, Prisma and Supabase, a bilingual portfolio with projects,
experience, a blog and an admin panel.
