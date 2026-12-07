# Manual steps

Settings that only the owner can change in a provider's panel. The list is collected during the
work and done in one go; each item says where and why. Done items move to the bottom with a date.

## Order

Do them in this order (most impact first); details per provider below.

1. Sign in on production and finish onboarding (confirm the proposed username).
2. Cloudflare: delete the extra DKIM record.
3. Vercel: check `RESEND_API_KEY` / `EMAIL_FROM` (Production only, Sensitive).
4. Resend: tracking off, confirm the region.
5. Supabase: Redirect URLs include `https://www.demircucu.com/**`.
6. One real Google and one LinkedIn sign-in on production, then check automatic linking once.
7. Vercel: `NOTIFICATION_SECRETS_KEY` (only for SMS / WhatsApp).
8. Optional: a Twilio account for SMS / WhatsApp (a new paid service).

## Open

### Cloudflare (DNS for demircucu.com)

- **Delete the extra DKIM record.** `resend._domainkey.demircucu.com` has two TXT records (seen
  on 2026-12-04). Keep only the one whose value matches Resend → Domains → demircucu.com →
  DKIM; delete the other. Two records make DKIM verification ambiguous.

### Supabase (production project; staging the same)

- **Redirect URLs include the www host:** Authentication → URL Configuration → Redirect URLs
  must contain `https://www.demircucu.com/**` (the host of `NEXT_PUBLIC_APP_URL`; the social
  sign-in callback is `https://www.demircucu.com/<locale>/auth/callback?next=...`), and Site URL
  should be `https://www.demircucu.com`. If only `https://demircucu.com/**` is listed, Supabase
  ignores the callback and sends the user to the Site URL without a session. This cannot be read
  from outside the panel; check it once (2026-12-07).
- **Finish one real sign-in per provider** on production (Google, then LinkedIn): the flow must
  end signed in on the onboarding or the requested page, not on the home page signed out. The
  provider screens were reached without `redirect_uri_mismatch` on 2026-12-07; the last leg
  (Supabase back to our callback) needs a real account.
- **Check automatic linking once** after Google sign-in is on: with an existing e-mail and password account,
  sign in with Google using the same (verified) address; the result must be one account with
  both providers (profile shows both), not a second account.

### Resend

- **Confirm the region** of the `demircucu.com` domain (Domains → the domain). The privacy page
  says Ireland (EU); if it is another region, say which and the text is changed.
- **Click and open tracking: off** (Domains → the domain → Configuration), if not already.

### Vercel

- **Notification key:** set `NOTIFICATION_SECRETS_KEY` for **Production** (and Preview if you
  test channel settings there), marked Sensitive: `openssl rand -base64 32`. Without it SMS /
  WhatsApp settings cannot be saved; nothing else depends on it.
- **Check** that `RESEND_API_KEY` and `EMAIL_FROM` (`demircucu.com <no-reply@demircucu.com>`)
  are set for **Production only** (Settings → Environment Variables), marked Sensitive.

## Done

- 2026-12-07: Google and LinkedIn (OIDC) OAuth apps created and turned on in Supabase, manual
  linking on, `AUTH_GOOGLE_ENABLED` and `AUTH_LINKEDIN_ENABLED` set to `true` in Vercel
  (Production). Checked: both flags read as on, both provider screens open without
  `redirect_uri_mismatch`, Apple stays off.

- 2026-12-04: Resend domain `demircucu.com` verified through the Cloudflare integration;
  Supabase Auth SMTP sends through Resend.
