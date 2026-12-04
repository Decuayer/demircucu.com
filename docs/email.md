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
| `EMAIL_FROM`     | Vercel, Production | `demircucu.com <no-reply@demircucu.com>`                |
| `EMAIL_REPLY_TO` | optional           | Default Reply-To when an e-mail sets none               |

Leave them unset for Preview and Development: previews must not e-mail real people.

## Setup

### 1. Resend domain

The sending domain is the root domain `demircucu.com`; the sender address is
`no-reply@demircucu.com`. `demircucu.com` has no MX record, so nothing is received at that
address: replies to the contact notice go to the visitor through Reply-To.

1. Resend → Domains → Add domain → `demircucu.com`, and choose the region. The privacy page names
   the region (`privacy.processors` in `messages/*.json`); keep both in line.
2. DNS is on Cloudflare: use Resend's Cloudflare integration ("Auto configure"), which adds the
   records itself. Expected result, as published on 2026-12-04:

   | Type  | Name                | Points to                                         | Purpose                      |
   | ----- | ------------------- | ------------------------------------------------- | ---------------------------- |
   | TXT   | `resend._domainkey` | `p=MIGfMA0...` (DKIM public key)                  | DKIM signature               |
   | CNAME | `send`              | `send.forge.rmta.net` (Resend's MX and SPF there) | Return-Path: bounces and SPF |
   | TXT   | `_dmarc`            | `v=DMARC1; p=none; rua=mailto:...`                | DMARC policy and reports     |

   The integration does not take care of DMARC. Check it separately: exactly one TXT record at
   `_dmarc.demircucu.com`. Start with `p=none`; after two to four weeks of passing reports (the
   `rua` address is Cloudflare's DMARC Management), move to `p=quarantine`.

   Exactly one TXT record may exist at `resend._domainkey`, the one Resend shows for the domain.
   A second one (left over from an earlier domain or account) makes DKIM verification ambiguous;
   delete the record that does not match Resend's value.

3. Wait for "Verified" in Resend.
4. Domain settings → click tracking and open tracking must stay **off**. Click tracking rewrites
   links, which breaks confirmation links and sends visitors through a tracking host; open
   tracking adds a tracking pixel the privacy page does not describe.

To check the published records without the dashboard:

```sh
dig +noall +answer TXT resend._domainkey.demircucu.com
dig +noall +answer MX send.demircucu.com
dig +noall +answer TXT _dmarc.demircucu.com
```

### 2. API keys

Use one key per sender, each "Sending access" and limited to `demircucu.com`, so either can be
revoked alone:

- Supabase Auth SMTP password: its own key;
- `RESEND_API_KEY` in Vercel (Production, marked Sensitive): a separate key.

Delete keys that are no longer used.

### 3. Supabase Auth SMTP

Supabase panel → the production project → Authentication → Emails → SMTP Settings:

| Field              | Value                    |
| ------------------ | ------------------------ |
| Enable custom SMTP | on                       |
| Sender email       | `no-reply@demircucu.com` |
| Sender name        | `demircucu.com`          |
| Host               | `smtp.resend.com`        |
| Port               | `465`                    |
| Username           | `resend`                 |
| Password           | the Supabase SMTP key    |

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
