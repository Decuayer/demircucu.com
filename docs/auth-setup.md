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
