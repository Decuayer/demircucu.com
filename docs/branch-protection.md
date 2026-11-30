# Branch protection

How `main` is protected, and what is left to switch on. GitHub settings are changed by the
maintainer; this document records them. Ruleset read from the API on 2026-11-30.

## Ruleset "main protection" (id 28335729)

Active, on the default branch, **no bypass actors** (nobody, including the owner, can skip it).

| Rule                          | Setting                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Pull request required         | 0 approvals; all review threads resolved; extra approval for unattributed changes is on |
| Merge method                  | Squash only                                                                             |
| Linear history                | Required                                                                                |
| Status checks                 | Required, and the branch must be up to date with `main` (strict)                        |
| Force push (non-fast-forward) | Blocked                                                                                 |
| Deletion                      | Blocked                                                                                 |

Repository settings next to it: squash merge only (merge commits and rebase merges off), the
squash commit takes the pull request title, head branches are deleted after merge.

### Required status checks

| Check                                  | Source                                           |
| -------------------------------------- | ------------------------------------------------ |
| `Lint, format, typecheck, schema`      | `ci.yml`                                         |
| `Unit tests`                           | `ci.yml`                                         |
| `Integration tests`                    | `ci.yml` (also merged coverage, docs/testing.md) |
| `Build (read-only database)`           | `ci.yml`                                         |
| `Supabase (RLS, auth trigger) and E2E` | `ci.yml` (Lighthouse runs here, report only)     |
| `Vercel`                               | Vercel GitHub app (Preview deployment)           |
| `Vercel Preview Comments`              | Vercel GitHub app                                |

A job's name is its check name: renaming a job in `ci.yml` makes the old required check wait
forever. Rename the check in the ruleset in the same change.

### Working with it

- Nothing is pushed to `main` directly; every change is a pull request from a branch.
- Force pushes only on one's own feature branch (after a rebase on `main`).
- Because checks are strict, a pull request behind `main` must be updated ("Update branch", or a
  rebase) and its checks run again before it can be merged. Dependabot rebases its own pull
  requests.

## To switch on

1. **Code scanning results** (after the first CodeQL run on `main`, from `codeql.yml`):
   ruleset > "Require code scanning results" > tool **CodeQL**, alerts **Errors**, security
   alerts **High or higher**. A pull request that adds such an alert then cannot be merged.
   CodeQL needs one completed analysis of `main` before the rule can be selected.
2. **New checks as required** (after they have run once on a pull request, so GitHub knows the
   names): `Dependency review` and `Secret scan (gitleaks)` from `security.yml`. CodeQL is
   enforced through rule 1 rather than as status checks.
3. **Dependency graph, Dependabot alerts and security updates** (Settings > Advanced Security):
   currently off. The dependency graph comes first: `Dependency review` fails with "Dependency
   review is not supported on this repository" until it is on (seen on PR #42; re-run the check
   afterwards). Version updates (`.github/dependabot.yml`) work without alerts; alerts list known
   vulnerabilities in the current dependencies (`npm audit` reports 9 on 2026-11-30, see
   `docs/security-review.md`) and security updates open fixes for them.
4. **Private vulnerability reporting** (Settings > Advanced Security): currently off. The issue
   template points security reports there.

Already on: secret scanning and push protection.

### Pull requests from Dependabot

They run the same required checks. Two things to watch on the first ones:

- workflows triggered by Dependabot get no repository secrets: `Preview E2E` skips itself with a
  warning (no bypass secret); the required checks above need no secrets;
- the required `Vercel` checks appear only if Vercel deploys Dependabot's branches. If a
  Dependabot pull request waits on them forever, allow those deployments in the Vercel project
  (Git settings) or merge such updates through a branch of one's own.
