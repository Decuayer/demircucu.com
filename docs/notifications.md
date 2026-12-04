# Notifications

How the site tells its staff (admins, moderators) and authors what happened. In-app and e-mail
work today; SMS and WhatsApp are built and switched off until their provider is configured in the
admin panel.

## Architecture

```mermaid
flowchart LR
  mutation[Server action<br/>one transaction] --> outbox[(NotificationEvent)]
  outbox -- after the response --> dispatch[Dispatcher]
  cron[Nightly job 00:15 UTC] --> dispatch
  dispatch --> prefs{Preferences}
  prefs --> inapp[(Notification<br/>in-app, grouped)]
  prefs --> deliveries[(NotificationDelivery)]
  deliveries --> email[E-mail · Resend]
  deliveries --> sms[SMS · Twilio]
  deliveries --> wa[WhatsApp · Twilio]
```

1. **Outbox.** A mutation writes its event with `emitEvent(tx, type, payload)` in its own
   transaction: a rolled-back change leaves no notification (tested). Payloads hold ids and short
   labels only, never message texts or addresses.
2. **Dispatch.** `dispatchAfterResponse` runs the dispatcher with `after()`, so no request waits
   for e-mail or SMS. A claim (`dispatchedAt`) makes each event run once; a failure releases it
   for the next run. The nightly job picks up anything left over.
3. **Recipients.** Staff events go to admins and moderators with the section's permission
   (Messages → `messages.manage`, Comments → `comments.moderate`, Blog → `blog.review`, Users and
   Security → `users.manage`, System → `settings.manage`), never to the person who caused the event
   and never to a banned account. Author events go to the post's author, by e-mail only (users
   have no in-app notification centre).
4. **Deliveries.** One row per event, recipient and channel (`idempotencyKey`), status `PENDING`,
   `SENT`, `FAILED` or `SKIPPED`, with the attempt count and the last error. A channel that is not
   configured is recorded as `SKIPPED` and never fails. Failed deliveries are retried by the
   nightly job with exponential backoff (5, 10, 20, 40 minutes) up to five attempts; the admin can
   retry one by hand. With a daily schedule, a retry happens at the latest the next night.

## Event catalog

`lib/notifications/catalog.ts`; texts in `messages/*.json` under `notifications.events`.

| Event                               | Section  | Severity | Default channels              | Recipients |
| ----------------------------------- | -------- | -------- | ----------------------------- | ---------- |
| `contact_message.received`          | Messages | info     | in-app, e-mail                | staff      |
| `comment.created`                   | Comments | info     | in-app (grouped per post)     | staff      |
| `blog.submitted`                    | Blog     | info     | in-app, e-mail                | staff      |
| `blog.revision_submitted`           | Blog     | info     | in-app, e-mail                | staff      |
| `blog.published`                    | Blog     | info     | in-app                        | staff      |
| `blog.edited_by_admin`              | Blog     | info     | in-app                        | staff      |
| `blog.author_status_changed`        | Blog     | info     | e-mail                        | author     |
| `user.registered`                   | Users    | info     | in-app (grouped)              | staff      |
| `user.banned`                       | Users    | warning  | in-app, e-mail                | staff      |
| `user.role_changed`                 | Users    | warning  | in-app, e-mail                | staff      |
| `quota.exceeded_repeatedly`         | Users    | warning  | in-app                        | staff      |
| `security.admin_login_failed_burst` | Security | critical | in-app, e-mail, SMS, WhatsApp | staff      |
| `github_sync.failed`                | System   | warning  | in-app, e-mail                | staff      |
| `system.job_failed`                 | System   | critical | in-app, e-mail                | staff      |

Signals that come from patterns rather than one mutation (`lib/notifications/signals.ts`) are
emitted at most once per window: a new account once per user, failed admin sign-ins after five in
15 minutes and then once an hour, a reached quota once per user and day.

Comment reports are not part of the site, so there is no `comment.reported` event.

## Noise control and preferences

- **Grouping:** events with a group key (comments on one post, new members, contact messages)
  within `PlatformSettings.notificationGroupMinutes` (15) add to one unread in-app notification
  ("3 new comments").
- **E-mail mode:** instant or a daily digest (one e-mail with the day's items, sent by the nightly
  job). Critical events are always instant. An hourly digest is not offered: the hosting plan runs
  schedules once a day.
- **Quiet hours** (SMS, WhatsApp): deliveries wait until the window ends in the recipient's time
  zone; critical events are not held back.
- **Preferences:** an event x channel matrix, section master switches and channel switches.
  Only choices that differ from the catalog's defaults are stored, so a new event needs no
  migration. Resolution: channel switch, then section switch, then the event's own choice, then
  the default. Authors have one choice: e-mails about their posts' review decisions.

## Channels

Every channel implements `NotificationChannel` (`lib/notifications/channels/types.ts`):
`id`, `isConfigured()`, `send(message, recipient) -> DeliveryResult`.

| Channel  | Implementation                           | Configured by                                    |
| -------- | ---------------------------------------- | ------------------------------------------------ |
| In-app   | dispatcher (`Notification` rows)         | always on                                        |
| E-mail   | `channels/email.ts` over `lib/email`     | `RESEND_API_KEY`, `EMAIL_FROM` (`docs/email.md`) |
| SMS      | `channels/twilio.ts`                     | admin panel, after a successful test send        |
| WhatsApp | `channels/twilio.ts` (approved template) | admin panel, after a successful test send        |

SMS and WhatsApp messages carry the event's title and a link to the admin panel only: no names,
addresses or message texts.

### Adding a channel or a provider

1. Implement `NotificationChannel` in `lib/notifications/channels/<name>.ts`: a fetch-based
   adapter, a zod schema for its settings and one for its credentials, failures as values
   (`retryable` for 429, 5xx and network errors).
2. For a new SMS or WhatsApp provider: accept its name in `channelConfigSchema`
   (`lib/notifications/config.ts`) and build it in `channelFromRow`.
3. For a new channel kind: add it to the `NotificationChannelKind` enum (migration) and to
   `CHANNELS`, and return it from `channelFor` in the dispatcher.
4. Unit tests with a mocked `fetch`: request shape, error mapping, no personal data in messages.

### Credentials (SMS, WhatsApp)

- Entered in the admin panel; stored with AES-256-GCM, a random 96-bit IV per encryption and the
  additional data `"<channel>:<configVersion>"`, so a ciphertext copied to another channel or
  version does not decrypt. Key: `NOTIFICATION_SECRETS_KEY` (32 bytes, base64), version
  `NOTIFICATION_SECRETS_KEY_VERSION`.
- Never returned: the panel shows the last four characters (`••••abcd`); responses, logs and audit
  records never contain them (tested).
- Saving a configuration starts a new version and switches the channel off; a successful test
  send verifies that version; only a verified version can be switched on (also a database CHECK).

**Key rotation:** generate a key (`openssl rand -base64 32`); set it as
`NOTIFICATION_SECRETS_KEY` with the version one higher and keep the old one as
`NOTIFICATION_SECRETS_KEY_PREVIOUS` / `_PREVIOUS_VERSION`; deploy; run
`scripts/rotate-notification-key.ts` (dry run, then `--apply`); remove the previous key.
Verified channels stay verified.

## Nightly job

One Vercel schedule (`/api/cron/analytics`, 00:15 UTC, `CRON_SECRET`) runs isolated steps:
analytics aggregation, pending dispatches, delivery retries, the e-mail digest, audit log
retention. Each step has a time budget and works in batches inside the function's 300 seconds; a
failing step is recorded (`system.job_failed` audit record and notification) and the next step
runs anyway.

## Screens

- **Bell** (admin sidebar and the phone bar): the unread count from
  `GET /api/admin/notifications/unread`, polled every minute while the tab is visible and at once
  when it becomes visible again.
- **`/admin/notifications`:** the staff member's own notifications (unread filter, grouped count,
  severity, mark one or all read, load more).
- **`/admin/notifications/preferences`:** the event x channel matrix for the sections the role
  receives, section switches, and per channel: on/off, instant or daily digest (e-mail), quiet
  hours with time zone (SMS, WhatsApp). Each change saves at once.
- **`/admin/notifications/channels`** (ADMIN): SMS and WhatsApp settings; credentials are typed
  once and shown only as their last characters, "Send a test" verifies the version, "Switch on"
  only after a passed test, "Clear settings".
- **`/admin/notifications/deliveries`** (ADMIN): channel and status filters, attempts, the last
  error, "Retry" for failed deliveries.
