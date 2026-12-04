-- Community phase 1/7, identity. Additive: the running release keeps working.
--
--   1. Generated DDL: Role MODERATOR, profile fields (username, display name preference,
--      onboarding, ban, mirrored auth fields), indexes.
--   2. Constraints: username format (lowercase, 3-30 characters, no doubled separators) and ban
--      consistency. zod applies the same rules; the reserved-word list lives in lib/users.
--   3. Supabase only: the auth.users triggers mirror e-mail, confirmation time, last sign-in and
--      providers into Profile, read the name from `name` or `full_name`, and never block a sign-up
--      or sign-in: a failure is caught and raised as a WARNING (Postgres log).

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "DisplayNamePreference" AS ENUM ('FULL_NAME', 'USERNAME');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'MODERATOR';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "authProviders" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "avatarPath" TEXT,
ADD COLUMN     "banReason" VARCHAR(1000),
ADD COLUMN     "bannedAt" TIMESTAMP(3),
ADD COLUMN     "bannedById" TEXT,
ADD COLUMN     "bannedUntil" TIMESTAMP(3),
ADD COLUMN     "bio" VARCHAR(500),
ADD COLUMN     "displayNamePreference" "DisplayNamePreference" NOT NULL DEFAULT 'FULL_NAME',
ADD COLUMN     "editorTourCompletedAt" TIMESTAMP(3),
ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "lastSignInAt" TIMESTAMP(3),
ADD COLUMN     "onboardingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "username" TEXT,
ADD COLUMN     "usernameChangedAt" TIMESTAMP(3),
ADD COLUMN     "usernameConfirmedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Profile_username_key" ON "Profile"("username");

-- CreateIndex
CREATE INDEX "Profile_role_idx" ON "Profile"("role");

-- CreateIndex
CREATE INDEX "Profile_createdAt_idx" ON "Profile"("createdAt");

-- CreateIndex
CREATE INDEX "Profile_bannedAt_idx" ON "Profile"("bannedAt");

-- AddForeignKey
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_avatarPath_fkey" FOREIGN KEY ("avatarPath") REFERENCES "MediaFile"("path") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. Constraints -----------------------------------------------------------------------------

ALTER TABLE "Profile" ADD CONSTRAINT "Profile_username_format" CHECK (
  "username" IS NULL OR (
    char_length("username") BETWEEN 3 AND 30
    AND "username" ~ '^[a-z0-9]([a-z0-9._]*[a-z0-9])?$'
    AND "username" !~ '[._]{2}'
  )
);

ALTER TABLE "Profile" ADD CONSTRAINT "Profile_ban_consistency" CHECK (
  ("bannedAt" IS NULL AND "bannedUntil" IS NULL AND "banReason" IS NULL AND "bannedById" IS NULL)
  OR (
    "bannedAt" IS NOT NULL AND "banReason" IS NOT NULL
    AND ("bannedUntil" IS NULL OR "bannedUntil" > "bannedAt")
  )
);

-- 3. Auth mirroring (Supabase only) ----------------------------------------------------------

DO $migration$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE NOTICE 'auth.users not found; skipping Supabase Auth profile mirroring';
    RETURN;
  END IF;

  CREATE SCHEMA IF NOT EXISTS app_private;
  REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

  -- Google and LinkedIn send `name` or `full_name`; Apple sends a name on the first sign-in only.
  CREATE OR REPLACE FUNCTION app_private.profile_display_name(meta jsonb)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  SET search_path = ''
  AS $fn$
    SELECT NULLIF(
      left(
        btrim(regexp_replace(
          COALESCE(NULLIF(btrim(meta ->> 'name'), ''), meta ->> 'full_name', ''),
          '[[:cntrl:]]', '', 'g'
        )),
        80
      ),
      ''
    )
  $fn$;

  CREATE OR REPLACE FUNCTION app_private.auth_providers(app_meta jsonb)
  RETURNS text[]
  LANGUAGE sql
  IMMUTABLE
  SET search_path = ''
  AS $fn$
    SELECT COALESCE(
      ARRAY(
        SELECT DISTINCT p FROM jsonb_array_elements_text(
          CASE WHEN jsonb_typeof(app_meta -> 'providers') = 'array'
            THEN app_meta -> 'providers' ELSE '[]'::jsonb END
        ) AS p ORDER BY p
      ),
      ARRAY[]::text[]
    )
  $fn$;

  CREATE OR REPLACE FUNCTION app_private.handle_new_auth_user()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
  AS $fn$
  BEGIN
    BEGIN
      INSERT INTO public."Profile" (
        id, email, name, role, "emailVerifiedAt", "lastSignInAt", "authProviders",
        "createdAt", "updatedAt"
      )
      VALUES (
        NEW.id::text,
        COALESCE(NEW.email, NEW.id::text || '@users.invalid'),
        app_private.profile_display_name(NEW.raw_user_meta_data),
        'USER',
        NEW.email_confirmed_at AT TIME ZONE 'UTC',
        NEW.last_sign_in_at AT TIME ZONE 'UTC',
        app_private.auth_providers(NEW.raw_app_meta_data),
        now(),
        now()
      )
      ON CONFLICT DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      -- Never block a sign-up: the application repairs a missing profile on the next request.
      RAISE WARNING 'Profile creation failed for auth user %: % %', NEW.id, SQLSTATE, SQLERRM;
    END;
    RETURN NEW;
  END
  $fn$;

  CREATE OR REPLACE FUNCTION app_private.handle_auth_user_updated()
  RETURNS trigger
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = ''
  AS $fn$
  BEGIN
    BEGIN
      UPDATE public."Profile" SET
        email = COALESCE(NEW.email, email),
        "emailVerifiedAt" = NEW.email_confirmed_at AT TIME ZONE 'UTC',
        "lastSignInAt" = NEW.last_sign_in_at AT TIME ZONE 'UTC',
        "authProviders" = app_private.auth_providers(NEW.raw_app_meta_data),
        "updatedAt" = now()
      WHERE id = NEW.id::text;
    EXCEPTION WHEN OTHERS THEN
      -- Never block a sign-in or an e-mail change because the mirror failed.
      RAISE WARNING 'Profile mirror failed for auth user %: % %', NEW.id, SQLSTATE, SQLERRM;
    END;
    RETURN NEW;
  END
  $fn$;

  REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_private FROM PUBLIC;

  DROP TRIGGER IF EXISTS on_auth_user_email_changed ON auth.users;
  DROP FUNCTION IF EXISTS app_private.handle_auth_user_email_change();

  DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
  CREATE TRIGGER on_auth_user_updated
    AFTER UPDATE OF email, email_confirmed_at, last_sign_in_at, raw_app_meta_data ON auth.users
    FOR EACH ROW
    WHEN (
      NEW.email IS DISTINCT FROM OLD.email
      OR NEW.email_confirmed_at IS DISTINCT FROM OLD.email_confirmed_at
      OR NEW.last_sign_in_at IS DISTINCT FROM OLD.last_sign_in_at
      OR NEW.raw_app_meta_data -> 'providers' IS DISTINCT FROM OLD.raw_app_meta_data -> 'providers'
    )
    EXECUTE FUNCTION app_private.handle_auth_user_updated();

  -- on_auth_user_created and on_auth_user_deleted keep their names and now call the new bodies.

  UPDATE public."Profile" p SET
    "emailVerifiedAt" = u.email_confirmed_at AT TIME ZONE 'UTC',
    "lastSignInAt" = u.last_sign_in_at AT TIME ZONE 'UTC',
    "authProviders" = app_private.auth_providers(u.raw_app_meta_data)
  FROM auth.users u
  WHERE p.id = u.id::text;
END
$migration$;
