-- Community phase 6/7, audit log (docs/audit-log.md). Append-only:
--   * UPDATE and DELETE are rejected by a row trigger, TRUNCATE by a statement trigger;
--   * the only delete path is app_private.purge_audit_log(cutoff), the retention job, which
--     allows deletes for its own statement through a transaction-local setting.
-- Limit (documented): the application connects as the table owner, which can disable triggers;
-- the triggers stop mistakes and application bugs, not a database administrator.

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('USER', 'ADMIN', 'SYSTEM', 'CRON', 'ANONYMOUS');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'FAILURE', 'DENIED');

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "actorType" "ActorType" NOT NULL,
    "actorRole" "Role",
    "action" TEXT NOT NULL,
    "targetType" TEXT,
    "targetId" TEXT,
    "outcome" "AuditOutcome" NOT NULL,
    "reason" VARCHAR(2000),
    "changes" JSONB,
    "requestId" TEXT,
    "ipAddress" INET,
    "userAgent" VARCHAR(512),
    "metadata" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_occurredAt_idx" ON "AuditLog"("occurredAt");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_occurredAt_idx" ON "AuditLog"("actorId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_occurredAt_idx" ON "AuditLog"("targetType", "targetId", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditLog_action_occurredAt_idx" ON "AuditLog"("action", "occurredAt");

-- CreateIndex
CREATE INDEX "AuditLog_ipAddress_occurredAt_idx" ON "AuditLog"("ipAddress", "occurredAt");

-- 2. Immutability ----------------------------------------------------------------------------

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

CREATE OR REPLACE FUNCTION app_private.audit_log_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.audit_log_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'AuditLog is append-only: % rejected', TG_OP
    USING ERRCODE = 'P0001', HINT = 'Use app_private.purge_audit_log() for retention.';
END
$fn$;

CREATE TRIGGER audit_log_immutable_rows
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION app_private.audit_log_immutable();

CREATE TRIGGER audit_log_immutable_truncate
  BEFORE TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION app_private.audit_log_immutable();

CREATE OR REPLACE FUNCTION app_private.purge_audit_log(cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
DECLARE
  removed integer;
BEGIN
  PERFORM set_config('app.audit_log_purge', 'on', true);
  DELETE FROM public."AuditLog" WHERE "occurredAt" < cutoff;
  GET DIAGNOSTICS removed = ROW_COUNT;
  PERFORM set_config('app.audit_log_purge', 'off', true);
  RETURN removed;
END
$fn$;

REVOKE ALL ON FUNCTION app_private.audit_log_immutable() FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.purge_audit_log(timestamptz) FROM PUBLIC;

-- 3. Row level security ----------------------------------------------------------------------

ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;
