# Authentication setup

Supabase Auth settings the application depends on, and what the database mirrors from Auth.
Provider setup for Google, LinkedIn and Apple is added with the social sign-in phase.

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
(Supabase → Logs → Postgres). Until the sign-in callback creates missing profiles (social sign-in
phase), a user left without a profile this way is treated as signed out by the application.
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
