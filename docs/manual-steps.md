# Manual steps

Settings that only the owner can change in a provider's panel. The list is collected during the
work and done in one go; each item says where and why. Done items move to the bottom with a date.

## Open

### Cloudflare (DNS for demircucu.com)

1. **Delete the extra DKIM record.** `resend._domainkey.demircucu.com` has two TXT records (seen
   on 2026-12-04). Keep only the one whose value matches Resend → Domains → demircucu.com →
   DKIM; delete the other. Two records make DKIM verification ambiguous.

### Supabase (production project; staging the same)

2. **Allow manual linking:** Authentication → Sign In / Providers → "Allow manual linking": on.
   Needed for linking Google and LinkedIn on the profile page (`docs/auth-setup.md`).

3. **Google sign-in:** create the OAuth client, turn the provider on in Supabase, then set
   `AUTH_GOOGLE_ENABLED=true` in Vercel (Production) and redeploy (`docs/auth-setup.md` →
   Google). Until then the Google button stays hidden.
4. **LinkedIn sign-in:** create the app with "Sign In with LinkedIn using OpenID Connect", turn
   on **LinkedIn (OIDC)** in Supabase, then set `AUTH_LINKEDIN_ENABLED=true` in Vercel
   (Production) and redeploy (`docs/auth-setup.md` → LinkedIn).
5. **Check automatic linking once** after 3: with an existing e-mail and password account,
   sign in with Google using the same (verified) address; the result must be one account with
   both providers (profile shows both), not a second account.

### Resend

3. **Confirm the region** of the `demircucu.com` domain (Domains → the domain). The privacy page
   says Ireland (EU); if it is another region, say which and the text is changed.
4. **Click and open tracking: off** (Domains → the domain → Configuration), if not already.

### Vercel

5. **Check** that `RESEND_API_KEY` and `EMAIL_FROM` (`demircucu.com <no-reply@demircucu.com>`)
   are set for **Production only** (Settings → Environment Variables), marked Sensitive.

## Done

- 2026-12-04: Resend domain `demircucu.com` verified through the Cloudflare integration;
  Supabase Auth SMTP sends through Resend.
