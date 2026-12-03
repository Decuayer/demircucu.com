# Contributing

This is a personal site, so its content and direction are decided by its owner. Bug reports,
corrections and focused improvements to the code are welcome.

## Issues

- Bugs and suggestions: open an issue with the matching template (the forms are in Turkish; an
  English description is fine).
- Security problems: do not open an issue; follow [SECURITY.md](SECURITY.md).
- Content (posts, project texts, the CV) is not open to contributions.

## Development

Set up the project as described in the [README](README.md#getting-started). The architecture is
explained in [docs/architecture.md](docs/architecture.md) and the test layers in
[docs/testing.md](docs/testing.md).

Conventions the code follows:

- **No hardcoded interface text.** Every visible string comes from `messages/tr.json` and
  `messages/en.json`, in both languages.
- **Server-side authorisation.** Server actions and route handlers call `requireAdmin()` or
  `requireUser()`; input is validated with zod in `lib/validation/`; actions return error codes,
  not messages.
- **Caching.** Reads live in `lib/data/` behind `"use cache"` with tags; a mutation invalidates
  through the map in `lib/cache/tags.ts` and nowhere else.
- **Database.** Schema changes come with a Prisma migration; every table in `public` keeps row
  level security enabled (an integration test enforces it). Migrations are never run by the
  build.
- **Accessibility.** Pages must pass the axe gate (WCAG 2.2 AA, target size) in both themes, on a
  phone and a desktop.
- **Tests with the change.** A behaviour change comes with a test at the lowest layer that can
  show it: unit, integration or end to end.

## Pull requests

1. Branch from `main`; never push to `main` directly (it is protected).
2. Use [Conventional Commits](https://www.conventionalcommits.org/) with a lower-case subject,
   for example `fix(blog): keep the reading progress at 100 % at the end`. A commit hook
   (commitlint) checks the message, and lint-staged formats staged files.
3. Before pushing, after the last change:

   ```sh
   npm run lint && npm run typecheck && npm run format:check
   npm run test:coverage          # raises the coverage floors if coverage went up; commit them
   CI=1 npm run test:coverage     # must pass exactly as CI runs it
   ```

   and the end-to-end suite for anything visible (`npm run e2e:prepare && npm run e2e:build &&
npm run test:e2e`).

4. Fill in the pull request template. Keep pull requests small and about one thing.
5. All required checks must pass and review threads must be resolved; pull requests are merged
   by squashing, so the pull request title becomes the commit on `main` and follows the same
   convention.

## License

By contributing you agree that your code contribution is released under the
[MIT License](LICENSE). The site's content is not covered by it; see [NOTICE](NOTICE).
