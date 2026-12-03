# Branch protection

How `main` is protected. GitHub settings are changed by the maintainer; this document records
them. Ruleset and security settings re-read from the API on 2026-11-30, after the phase 9 changes
(PR #42) were switched on.

## Ruleset "main protection" (id 28335729)

Active, on the default branch, **no bypass actors** (nobody, including the owner, can skip it).

| Rule                          | Setting                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------- |
| Pull request required         | 0 approvals; all review threads resolved; extra approval for unattributed changes is on |
| Merge method                  | Squash only                                                                             |
| Linear history                | Required                                                                                |
| Status checks                 | Required, and the branch must be up to date with `main` (strict)                        |
| Code scanning results         | CodeQL: alerts at "Errors", security alerts "High or higher"                            |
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
| `Supabase (RLS, auth trigger) and E2E` | `ci.yml`: combines the two E2E shards            |
| `Vercel`                               | Vercel GitHub app (Preview deployment)           |
| `Vercel Preview Comments`              | Vercel GitHub app                                |
| `Dependency review`                    | `security.yml` (pull requests only)              |
| `Secret scan (gitleaks)`               | `security.yml`                                   |

The E2E shards (`E2E (shard 1/2)`, `E2E (shard 2/2)`), `E2E scope`, `E2E report` and
`Lighthouse (report only)` are not required: the combining job carries their result, and passes
when only documentation changed (`docs/testing.md`, "CI E2E scope").

CodeQL (`codeql.yml`) is not a required status check; it is enforced by the code scanning rule:
a pull request cannot be merged while its analysis has a new CodeQL alert at those levels.

A job's name is its check name: renaming a job in `ci.yml` makes the old required check wait
forever. Rename the check in the ruleset in the same change.

### Working with it

- Nothing is pushed to `main` directly; every change is a pull request from a branch.
- Force pushes only on one's own feature branch (after a rebase on `main`).
- Because checks are strict, a pull request behind `main` must be updated ("Update branch", or a
  rebase) and its checks run again before it can be merged. Dependabot rebases its own pull
  requests.

## Security settings

Settings > Advanced Security, all on (2026-11-30):

- dependency graph (needed by `Dependency review`);
- Dependabot alerts and Dependabot security updates (fix pull requests for alerts; version
  updates come from `.github/dependabot.yml`);
- private vulnerability reporting (the issue template points security reports there);
- secret scanning and push protection.

Off: secret scanning for non-provider patterns and validity checks (optional).

### Pull requests from Dependabot

They run the same required checks, including `Vercel` (Vercel deploys their branches, checked on
the first ones, #43–#49). Workflows triggered by Dependabot get no repository secrets:
`Preview E2E` skips itself with a warning (no bypass secret); the required checks need no
secrets.
