# Manual steps

Settings that only the owner can change in a provider's panel. The list is collected during the
work and done in one go; each item says where and why. Done items move to the bottom with a date.

## Order

Do them in this order (most impact first); details per provider below.

1. Sign in on production and finish onboarding (confirm the proposed username).
2. Cloudflare: delete the extra DKIM record.
3. Vercel: check `RESEND_API_KEY` / `EMAIL_FROM` (Production only, Sensitive).
4. Resend: tracking off, confirm the region.
5. Supabase: allow manual linking.
6. Google sign-in, then check automatic linking once.
7. LinkedIn sign-in.
8. Vercel: `NOTIFICATION_SECRETS_KEY` (only for SMS / WhatsApp).
9. Optional: a Twilio account for SMS / WhatsApp (a new paid service).

## Open

### Cloudflare (DNS for demircucu.com)

- **Delete the extra DKIM record.** `resend._domainkey.demircucu.com` has two TXT records (seen
  on 2026-12-04). Keep only the one whose value matches Resend → Domains → demircucu.com →
  DKIM; delete the other. Two records make DKIM verification ambiguous.

### Supabase (production project; staging the same)

- **Allow manual linking:** Authentication → Sign In / Providers → "Allow manual linking": on.
  Needed for linking Google and LinkedIn on the profile page (`docs/auth-setup.md`).

- **Google sign-in:** create the OAuth client, turn the provider on in Supabase, then set
  `AUTH_GOOGLE_ENABLED=true` in Vercel (Production) and redeploy (`docs/auth-setup.md` →
  Google). Until then the Google button stays hidden.
- **LinkedIn sign-in:** create the app with "Sign In with LinkedIn using OpenID Connect", turn
  on **LinkedIn (OIDC)** in Supabase, then set `AUTH_LINKEDIN_ENABLED=true` in Vercel
  (Production) and redeploy (`docs/auth-setup.md` → LinkedIn).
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

- 2026-12-04: Resend domain `demircucu.com` verified through the Cloudflare integration;
  Supabase Auth SMTP sends through Resend.
