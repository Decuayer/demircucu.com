# Authentication setup

Supabase Auth settings the application depends on, the social sign-in flow, and what the database
mirrors from Auth. Steps that need the owner's panels are also listed in `docs/manual-steps.md`.

## Social sign-in

Sign-up and sign-in use the same flow: `startOAuthSignIn(provider, locale, next)` (server action)
asks Supabase for the provider page with `redirectTo = /<locale>/auth/callback?next=...`; the
browser goes there; the provider returns to Supabase, Supabase to our callback, which exchanges
the code for a session (PKCE, `exchangeCodeForSession`). `next` is only ever a same-site path
under a locale (`safeNextPath`); anything else falls back to the locale home. Provider errors
(`?error=`) end on the login page with one generic message.

| Provider | Supabase provider | Server flag             |
| -------- | ----------------- | ----------------------- |
| Google   | `google`          | `AUTH_GOOGLE_ENABLED`   |
| LinkedIn | `linkedin_oidc`   | `AUTH_LINKEDIN_ENABLED` |
| Apple    | `apple`           | `AUTH_APPLE_ENABLED`    |

Every provider is off until its flag is `true` (Vercel environment, server-only): without it the
button is not rendered and the server refuses the provider (`providerDisabled`). Turn a flag on
only after the provider works in the Supabase panel.

The value must be exactly `true` after trimming spaces (`"true"`, `" true "`); `TRUE`, `1` or
`yes` count as off. No other variable is involved.

The buttons (`components/auth/social-sign-in.tsx`) sit on `/<locale>/auth/login` and
`/<locale>/auth/register` (`/<locale>/login` and `/<locale>/register` redirect there). Those
pages are prerendered at build time, but the flags are read per request, in a dynamic hole of the
static shell (`await connection()` inside a Suspense boundary), so a flag is never frozen into
the build. Changing a flag still needs a **redeploy**, because Vercel gives environment
changes only to new deployments; a redeploy that reuses the build cache is enough, no code change
or fresh build. The profile page (linking) reads the flags per request as well.

### Supabase redirect URLs

Authentication → URL Configuration → Redirect URLs must allow the callback of every locale on
the host of `NEXT_PUBLIC_APP_URL`, which is `https://www.demircucu.com` in production:
`https://www.demircucu.com/**` (and `https://demircucu.com/**` if the bare domain is used), and
the Preview / local equivalents already listed for e-mail links. A `redirectTo` that is not
allowed is not an error: Supabase silently sends the user to the Site URL instead, so the sign-in
ends on the home page without a session. Each provider's console gets Supabase's own callback,
`https://<project-ref>.supabase.co/auth/v1/callback`, not ours.

### Google

1. Google Cloud Console → APIs & Services → OAuth consent screen: External, app name
   "demircucu.com", support e-mail, authorised domain `demircucu.com`, scopes `openid`, `email`,
   `profile`.
2. Credentials → Create OAuth client ID → Web application. Authorised JavaScript origin
   `https://demircucu.com`; authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Sign In / Providers → Google: on, paste the client ID and secret.
4. Vercel (Production): `AUTH_GOOGLE_ENABLED=true`, then redeploy.

### LinkedIn (OpenID Connect)

1. LinkedIn Developers → Create app (company page required), then Products → "Sign In with
   LinkedIn using OpenID Connect".
2. Auth → Authorized redirect URL: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. Supabase → Providers → **LinkedIn (OIDC)** (not the deprecated "LinkedIn"): on, client ID
   and secret.
4. Vercel (Production): `AUTH_LINKEDIN_ENABLED=true`, then redeploy.

### Apple (prepared, off)

Needs an Apple Developer account. When available: an App ID with "Sign in with Apple", a
Services ID (the client ID) with the domain and the Supabase callback URL, and a key (`.p8`) to
generate the client secret, which Apple lets expire after at most six months (renew it). Then
Supabase → Providers → Apple: on, and set `AUTH_APPLE_ENABLED=true` in Vercel. Apple sends the
name only on the first sign-in (the auth trigger stores it then) and may hide the e-mail behind
a private relay address, which is accepted as the account's address.

### Profiles of social accounts

The `auth.users` trigger creates the profile with the provider's `name` or `full_name`. If that
ever fails, the callback creates it (idempotent). The username is proposed and confirmed in
onboarding. The provider's avatar URL is never rendered; the image pipeline with the SSRF
guard imports it into our storage (community phase 2c).

## Account linking

- **Automatic:** Supabase links a social identity to an existing account when both carry the same
  **verified** e-mail address. Google and LinkedIn return verified addresses; e-mail and password
  accounts are verified by the confirmation link (`enable_confirmations`), and an unconfirmed
  account cannot sign in. Supabase does not link an identity to an account whose address is
  unverified, which prevents taking over an account by registering its address first. This is
  Supabase's documented behaviour; check it once on production (`docs/manual-steps.md`).
- **Manual:** signed-in users link more providers on their profile (`linkProvider`) and remove
  them (`unlinkProvider`); the last way to sign in can never be removed (`lastIdentity`).

## Manual linking

Users link and unlink Google or LinkedIn on their profile page (`linkIdentity` /
`unlinkIdentity`). Supabase allows this only with manual linking switched on.

- Local stack: `enable_manual_linking = true` in `supabase/config.toml` (restart the stack with
  `npm run supabase:stop && npm run supabase:start` after pulling the change).
- Hosted project: Supabase panel → Authentication → Sign In / Providers (Auth settings) →
  **Allow manual linking**: on.

## What the database mirrors from Auth

Triggers on `auth.users` keep these `Profile` columns current; the application reads them and
never writes them:

| Profile column    | Source                                                             |
| ----------------- | ------------------------------------------------------------------ |
| `email`           | `auth.users.email`                                                 |
| `name`            | `user_metadata.name`, else `full_name` (at sign-up only)           |
| `emailVerifiedAt` | `auth.users.email_confirmed_at`                                    |
| `lastSignInAt`    | `auth.users.last_sign_in_at`                                       |
| `authProviders`   | `app_metadata.providers` (e.g. `email`, `google`, `linkedin_oidc`) |

The trigger functions are `SECURITY DEFINER` with an empty `search_path`. A failure to write the
profile never blocks a sign-up or a sign-in: it is caught and logged as a Postgres `WARNING`
(Supabase → Logs → Postgres); the sign-in callback then creates the missing profile.
Deleting the Auth user deletes the profile.

## Permissions

Guards check permissions, never roles (`lib/auth/permissions.ts`):

| Role      | Permissions                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------ |
| USER      | none (own content only: comments, likes, community posts)                                        |
| MODERATOR | `admin.access`, `blog.review`, `comments.moderate`                                               |
| ADMIN     | all, including `users.manage`, `settings.manage`, `content.manage`, `media.manage`, `audit.view` |

Every server action, route handler and admin read calls `requirePermission(...)` or
`requireUser(...)` (`lib/auth/guards.ts`; `authorizeRoute(...)` in route handlers). The proxy
redirect is a convenience only.

## When an account changes: sessions

The Supabase session token (JWT, valid for up to an hour) is not the security boundary. The
guards read the profile from the database on every call (one query per request, shared through
React `cache`), so these changes apply to the **next server call**, whatever the token says:

| Change                | Server actions and route handlers                          | Session token / UI                                                                                                 |
| --------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Ban                   | Rejected at once (`banned`), and recorded in the audit log | Supabase `ban_duration` (set with the ban) makes the next token refresh fail: signed out within the token lifetime |
| Ban lifted or expired | Allowed again at once                                      | The user signs in again                                                                                            |
| Role change           | New permissions apply at once                              | Admin navigation updates on the next page load                                                                     |
| Onboarding finished   | Community actions allowed at once                          | `app_metadata.onboarded` is written with the admin API and the session refreshed, so the proxy stops redirecting   |

`app_metadata.onboarded` is only read by the proxy to decide on a redirect (UX); the guards use
the profile (`onboardingCompletedAt`, `usernameConfirmedAt`). Existing users get
`onboarded: false` from the username backfill until they confirm their username.

**Onboarding redirect** (`proxy.ts`, `needsOnboardingRedirect` in `lib/auth/routes.ts`): a
signed-in user whose token lacks `onboarded: true` is sent to `/<locale>/onboarding?next=<path>`
on page loads (GET/HEAD) only. The auth pages and the onboarding page itself are exempt (no
loop); server actions are POSTs and are refused by their guards (`onboardingRequired`) instead.
Comments and likes require a finished onboarding (`requireUser({ onboarded: true })`). If a
finished profile still has a token without the claim (a failed admin API call), the onboarding
page writes the claim again, refreshes the session and continues to `next`.

## Profile settings

`/<locale>/profile/*`, one route per section (deep links and the back button work): Profile
(photo, name, public name preference with preview, bio, username with live availability and the
change cooldown), Account (email, password for email accounts, linked providers), My activity
(likes and comments; `/profile/likes` redirects here with 308), Notifications (the author's review
emails), Security (sign out other sessions: `signOut({ scope: "others" })`), Danger zone
(account deletion, confirmed by typing the username). Each block saves on its own; forms warn
about unsaved changes. The public name everywhere comes from `getPublicDisplayName`
(`lib/users/display-name.ts`); with the username preference the full name is not sent to the
browser at all (comments).

## User management

Screens: `/admin/users` (server-side search in name, username and e-mail; filters for role,
status, sign-in method and join dates; sort and pages, all in the URL) and `/admin/users/<id>`
(overview, profile edit, ban with a reason until a time or permanently, role, quota, posts,
comments, the audit timeline and account deletion). The admin menu shows only the sections the
role may open; a moderator starts at the review queue.

`lib/admin/users.ts` (actions in `app/actions/admin-users.ts`, all `users.manage`, ADMIN only):

- **Ban:** until a time or permanently, with a required reason. Applied in the app
  (`Profile.bannedAt/bannedUntil/banReason`, read by every guard on every call) and in Supabase
  Auth (`ban_duration`, so session refreshes fail), in one transaction: if Supabase refuses, the
  database change is rolled back (`authProviderFailed`). Lifting the ban clears both.
- **Roles:** USER, MODERATOR, ADMIN; a change applies to the next server call.
- **Protections:** the last active admin can never be demoted, banned or deleted
  (`lastAdmin`); nobody bans themselves (`selfBan`).
- **Profile edits:** name, username (the admin skips the change cooldown), bio, display name
  preference, avatar removal.
- **Deletion** (by an admin, or by the user themselves, also when banned): `anonymize` keeps
  published and archived posts without an author ("deleted user") and the images they use;
  `remove` deletes the user's posts and images too. Unpublished work and unused images go in
  both cases. The Supabase user is deleted after the database transaction (its trigger then
  deletes the profile, comments and likes); a failed Auth deletion is reported and can be
  retried.

Every change is recorded in the audit log (`user.banned`, `user.unbanned`, `user.role_changed`,
`user.profile_updated`, `user.username_changed`, `user.deleted`).

Admin searches (users, comments, messages) are case-insensitive substring searches over these
small tables (`ILIKE`, with `%` and `_` escaped so they match literally); an index-backed search
(`pg_trgm`) is the next step only if the tables grow large. Bulk comment and message actions
write one audit record per item.
