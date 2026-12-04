# Audit log

Who did what, when and from where. This document covers the table and the guarantees the
database gives (community phase 1); the writing service, the action catalog and the admin viewer
are added by later phases.

## Record

| Column                   | Meaning                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------- |
| `occurredAt`             | UTC, `timestamptz(3)`                                                                 |
| `actorId`                | Profile id, or `NULL` (system, anonymous). No foreign key: records outlive accounts   |
| `actorType`, `actorRole` | `USER`, `ADMIN`, `SYSTEM`, `CRON`, `ANONYMOUS`; the role at the time of the action    |
| `action`                 | Dotted verb from the action catalog, e.g. `blog_post.approved`, `user.banned`         |
| `targetType`, `targetId` | What the action was about                                                             |
| `outcome`                | `SUCCESS`, `FAILURE` or `DENIED`                                                      |
| `reason`                 | Note or reason given with the action                                                  |
| `changes`                | Field-level `{ before, after }`; passwords, tokens, secrets and API keys are redacted |
| `requestId`              | Correlation id of the request                                                         |
| `ipAddress`, `userAgent` | `inet`; user agent truncated to 512 characters                                        |
| `metadata`               | Other context                                                                         |

Indexes: `(occurredAt)`, `(actorId, occurredAt)`, `(targetType, targetId, occurredAt)`,
`(action, occurredAt)`, `(ipAddress, occurredAt)`.

## Writing records

- One writer, `lib/audit/record.ts`. A mutation runs inside `withAudit(actor, (tx, audit) => …)`:
  its audit entries are written in the same transaction after the work, so a rolled-back mutation
  leaves no record. (Exception: `media.uploaded` is written right after the upload's single
  insert, because image processing takes longer than a transaction should stay open.)
- Actions come from the typed catalog `lib/audit/actions.ts`; target types from the same file.
- `changes` holds only the fields that changed. Long values are cut at 500 characters; keys that
  look sensitive (`password`, `token`, `secret`, `apiKey`, `authorization`, `cookie`, `credential`,
  `privateKey`, `otp`, `signature`, ciphertext parts) are replaced by `[redacted]` at any depth
  (`lib/audit/redact.ts`).
- A deleted contact message is recorded by id only: its sender's data is not copied into the log.
  A deleted comment keeps its text (up to 500 characters) as moderation evidence.
- Denied attempts at privileged actions (and any call by a banned account) are written by the
  guards as `auth.access_denied` with outcome `DENIED`, sampled to 20 records per actor (or IP
  address for anonymous visitors) per 10 minutes.
- `requestId` is set by `proxy.ts` on every page request and server action (a client-supplied
  value is replaced); route handlers under `/api` use the platform request id instead.

Covered so far: every admin and moderator action (content, tags, comments, contact messages,
media, settings, GitHub sync), denied access, and authentication: sign-up, sign-in (success with
the method; failures sampled per IP, without the e-mail address), sign-out, password reset
request and change, linking and unlinking providers, onboarding, username and profile changes (including the photo),
signing out other sessions (`auth.other_sessions_revoked`).
Notifications: channel settings (saved, tested, switched on or off, cleared; credentials never
appear, only their masked hints), preference changes and manual delivery retries. The nightly job
records each finished step as `system.job_completed` and a failing one as `system.job_failed`
(actor `CRON`).

## Append-only

- A row trigger rejects every `UPDATE` and `DELETE`, a statement trigger every `TRUNCATE`
  (`app_private.audit_log_immutable`).
- The only delete path is `app_private.purge_audit_log(cutoff)`, used by the retention job. It
  allows deletes for its own statement through a transaction-local setting and switches it off
  again; the purge writes its own `SYSTEM` audit record.
- The application code has no update or delete path for audit records.

### Limits (what this does not protect against)

The application connects to the database as the table owner. An owner (or a database
administrator) can disable triggers, set the purge setting by hand, or drop the table. The
triggers stop application bugs and mistakes, not someone with owner access to the database.

**No hash chain.** A chain (each record carrying the hash of the previous one) was considered and
not added (decision of 2026-12-04):

- it only proves tampering when the latest hash is anchored outside the database; without an
  external anchor, whoever can rewrite rows can rewrite the chain too;
- every audited write would wait on one lock to read the previous hash;
- the retention purge removes the start of the chain, so the chain would need checkpoints.

For this single-owner site, the triggers plus database backups are the proportionate control.

## Viewer

`/admin/audit` (`audit.view`, ADMIN): read-only, newest first, filters on the indexed columns
(area / action prefix, outcome, target type and id, actor id, time range), 50 records a page; the
changes, context, reason, request id, IP address and user agent of a record open per row. A user's
page shows that user's timeline (records by and about them).

## Retention

Records are kept for `PlatformSettings.auditRetentionMonths` (default 12 months), then removed by
the nightly job through `purge_audit_log` (its own step, recorded as `system.job_completed` with
the number of removed records).

**KVKK / GDPR.** IP addresses and user agents are stored for security purposes (detecting and
investigating abuse of accounts and of the admin panel), for the retention period above, and are
not used for anything else.
