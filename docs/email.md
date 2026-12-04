# E-mail

How demircucu.com sends e-mail. There are two senders, both through [Resend](https://resend.com):

| Sender                | What it sends                                         | Configured in                           |
| --------------------- | ----------------------------------------------------- | --------------------------------------- |
| Supabase Auth         | Sign-up confirmation, password reset (auth templates) | Supabase panel, custom SMTP (below)     |
| The app (`lib/email`) | Notifications: new contact message to the admins      | `RESEND_API_KEY`, `EMAIL_FROM` (Vercel) |

Before this change production used Supabase's built-in SMTP, which only delivers to members of the
Supabase organisation (2 e-mails per hour). On 2026-12-04, 4 of the 8 production accounts had
been sent a confirmation and never confirmed (aggregate read-only query, no addresses read).

## Application sender

- `lib/email/types.ts`: the `EmailSender` interface (`send(message) -> EmailResult`). Results
  are values: `sent`, `skipped` (not configured) or `failed` with a code and whether a retry
  can help. Nothing throws to the caller.
- `lib/email/resend.ts`: the Resend adapter over the REST API (`POST /emails`), without the SDK.
  10 second timeout, no redirects, `Idempotency-Key` when the caller gives one (Resend sends a
  key once within 24 hours). 429, 409, 5xx, timeouts and network errors are retryable; other
  4xx are final.
- `lib/email/config.ts`: reads and validates the environment with zod. Without
  `RESEND_API_KEY` and `EMAIL_FROM` every send is `skipped` (local development, Preview, tests);
  a partial or invalid configuration logs the variable names, never their values.
- `lib/email/templates/*`: plain text and HTML of each e-mail. Texts come from
  `messages/*.json` (`emails.*`); every value from a visitor is escaped, subjects are one line.
- Logs carry only the HTTP status and Resend's error name: no addresses, content or keys.

### Contact message notice

`submitContactMessage` stores the message and returns; `after()` then e-mails every ADMIN
profile (`lib/contact/notify.ts`). Reply-To is the visitor, so replying answers them. The message
id is the idempotency key. A failed send does not affect the visitor and is logged; the message
is always in the admin panel. Retries and per-admin preferences come with the notification
engine (outbox, delivery log), which will route this notice through it.

## Environment

| Variable         | Where              | Value                                                   |
| ---------------- | ------------------ | ------------------------------------------------------- |
| `RESEND_API_KEY` | Vercel, Production | Resend API key, "Sending access", limited to the domain |
| `EMAIL_FROM`     | Vercel, Production | `demircucu.com <no-reply@mail.demircucu.com>`           |
| `EMAIL_REPLY_TO` | optional           | Default Reply-To when an e-mail sets none               |

Leave them unset for Preview and Development: previews must not e-mail real people.

## Setup

### 1. Resend domain

1. Create the Resend account. Region: **eu-west-1 (Ireland)**; the privacy page names it.
2. Domains → Add domain → `mail.demircucu.com` (a sending subdomain keeps the root domain's
   reputation and any existing SPF record untouched).
3. Add the records Resend shows at the DNS provider of `demircucu.com`. Names are relative to
   `demircucu.com`; copy the values from Resend, they are per account:

   | Type | Name                      | Value                                   | Purpose                |
   | ---- | ------------------------- | --------------------------------------- | ---------------------- |
   | TXT  | `resend._domainkey.mail`  | `p=MIGfMA0...` (from Resend)            | DKIM signature         |
   | MX   | `send.mail` (priority 10) | `feedback-smtp.eu-west-1.amazonses.com` | Bounces (Return-Path)  |
   | TXT  | `send.mail`               | `v=spf1 include:amazonses.com ~all`     | SPF of the Return-Path |
   | TXT  | `_dmarc`                  | `v=DMARC1; p=none;`                     | DMARC policy           |

   Start DMARC with `p=none`; after two to four weeks without failures in Resend's logs, move to
   `p=quarantine`. A `rua=mailto:<address>` tag adds daily reports if a mailbox reads them. If
   `_dmarc.demircucu.com` already exists, keep the existing record instead of adding a second.

4. Wait for "Verified" in Resend.
5. Domain settings → turn **off** click tracking and open tracking. Click tracking rewrites
   links, which breaks confirmation links and sends visitors through a tracking host.

### 2. API keys

Create two keys, both "Sending access" and limited to `mail.demircucu.com`:

- `supabase-smtp`: the SMTP password for Supabase Auth;
- `app-production`: `RESEND_API_KEY` in Vercel (Production, marked Sensitive).

Separate keys can be revoked one at a time.

### 3. Supabase Auth SMTP

Supabase panel → the production project → Authentication → Emails → SMTP Settings:

| Field              | Value                         |
| ------------------ | ----------------------------- |
| Enable custom SMTP | on                            |
| Sender email       | `no-reply@mail.demircucu.com` |
| Sender name        | `demircucu.com`               |
| Host               | `smtp.resend.com`             |
| Port               | `465`                         |
| Username           | `resend`                      |
| Password           | the `supabase-smtp` key       |

Then:

- Authentication → Rate Limits → "Rate limit for sending emails": Supabase sets 30 per hour once
  custom SMTP is on; keep it (the app limits sign-up, reset and resend per IP and account too).
- Authentication → Emails → Templates: "Confirm signup" and "Reset password" must match
  `supabase/templates/confirmation.html` and `recovery.html` (subject in `supabase/config.toml`);
  their links use `token_hash`, so confirmation works in any browser.
- Authentication → URL Configuration: Site URL `https://demircucu.com`, redirect URLs include
  `https://demircucu.com/**`.

### 4. Check

1. Register with an address outside the Supabase organisation; the confirmation arrives and
   the link signs in. Request a password reset for the same account.
2. Send a contact message; the admins receive the notice and Reply-To is the visitor.
3. Resend → Logs: the three e-mails are "Delivered"; Supabase → Logs → Auth shows no SMTP errors.

Accounts that registered before the fix and never confirmed can request a new confirmation on
the "check your e-mail" page (`/auth/check-email`).
