-- Community phase 5/7, notifications: outbox (NotificationEvent), in-app notifications,
-- per-channel deliveries, preference overrides and the SMS / WhatsApp channel configuration.
-- Channels start UNCONFIGURED and off.

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "NotificationChannelKind" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationSection" AS ENUM ('MESSAGES', 'COMMENTS', 'BLOG', 'USERS', 'SECURITY', 'SYSTEM');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "EmailDeliveryMode" AS ENUM ('INSTANT', 'DAILY_DIGEST');

-- CreateEnum
CREATE TYPE "ChannelConfigStatus" AS ENUM ('UNCONFIGURED', 'CONFIGURED', 'VERIFIED');

-- CreateTable
CREATE TABLE "NotificationEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" "NotificationSeverity" NOT NULL,
    "payload" JSONB NOT NULL,
    "actorId" TEXT,
    "targetType" TEXT,
    "targetId" TEXT,
    "groupKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatchedAt" TIMESTAMP(3),
    "dispatchAttempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" VARCHAR(500),

    CONSTRAINT "NotificationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "severity" "NotificationSeverity" NOT NULL,
    "groupKey" TEXT,
    "count" INTEGER NOT NULL DEFAULT 1,
    "params" JSONB NOT NULL,
    "link" TEXT NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationDelivery" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "recipientId" TEXT,
    "channel" "NotificationChannelKind" NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" VARCHAR(500),
    "skipReason" VARCHAR(100),
    "idempotencyKey" TEXT NOT NULL,
    "digestKey" TEXT,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "channel" "NotificationChannelKind" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","eventType","channel")
);

-- CreateTable
CREATE TABLE "NotificationSectionSetting" (
    "userId" TEXT NOT NULL,
    "section" "NotificationSection" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSectionSetting_pkey" PRIMARY KEY ("userId","section")
);

-- CreateTable
CREATE TABLE "NotificationChannelSetting" (
    "userId" TEXT NOT NULL,
    "channel" "NotificationChannelKind" NOT NULL,
    "enabled" BOOLEAN,
    "emailMode" "EmailDeliveryMode",
    "quietStartMin" INTEGER,
    "quietEndMin" INTEGER,
    "timeZone" TEXT NOT NULL DEFAULT 'Europe/Istanbul',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationChannelSetting_pkey" PRIMARY KEY ("userId","channel")
);

-- CreateTable
CREATE TABLE "NotificationChannelConfig" (
    "channel" "NotificationChannelKind" NOT NULL,
    "provider" TEXT,
    "status" "ChannelConfigStatus" NOT NULL DEFAULT 'UNCONFIGURED',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "settings" JSONB,
    "secretCiphertext" BYTEA,
    "secretIv" BYTEA,
    "secretAuthTag" BYTEA,
    "secretKeyVersion" INTEGER,
    "secretHints" JSONB,
    "configVersion" INTEGER NOT NULL DEFAULT 0,
    "verifiedConfigVersion" INTEGER,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestError" VARCHAR(500),
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationChannelConfig_pkey" PRIMARY KEY ("channel")
);

-- CreateIndex
CREATE INDEX "NotificationEvent_dispatchedAt_createdAt_idx" ON "NotificationEvent"("dispatchedAt", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationEvent_type_createdAt_idx" ON "NotificationEvent"("type", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_createdAt_idx" ON "Notification"("recipientId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_recipientId_groupKey_readAt_idx" ON "Notification"("recipientId", "groupKey", "readAt");

-- CreateIndex
CREATE INDEX "Notification_eventId_idx" ON "Notification"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "NotificationDelivery_idempotencyKey_key" ON "NotificationDelivery"("idempotencyKey");

-- CreateIndex
CREATE INDEX "NotificationDelivery_status_nextAttemptAt_idx" ON "NotificationDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_channel_status_createdAt_idx" ON "NotificationDelivery"("channel", "status", "createdAt");

-- CreateIndex
CREATE INDEX "NotificationDelivery_eventId_idx" ON "NotificationDelivery"("eventId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "NotificationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "NotificationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationSectionSetting" ADD CONSTRAINT "NotificationSectionSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationChannelSetting" ADD CONSTRAINT "NotificationChannelSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Constraints -----------------------------------------------------------------------------

ALTER TABLE "Notification" ADD CONSTRAINT "Notification_count_positive" CHECK ("count" > 0);
ALTER TABLE "NotificationDelivery" ADD CONSTRAINT "NotificationDelivery_attempts_nonnegative"
  CHECK ("attempts" >= 0);
ALTER TABLE "NotificationChannelSetting" ADD CONSTRAINT "NotificationChannelSetting_quiet_hours" CHECK (
  ("quietStartMin" IS NULL AND "quietEndMin" IS NULL)
  OR (
    "quietStartMin" IS NOT NULL AND "quietEndMin" IS NOT NULL
    AND "quietStartMin" BETWEEN 0 AND 1439 AND "quietEndMin" BETWEEN 0 AND 1439
  )
);

-- A channel is on only when the current configuration version passed a test send. Every
-- comparison is NULL-safe: a NULL result would let the row through.
ALTER TABLE "NotificationChannelConfig" ADD CONSTRAINT "NotificationChannelConfig_enabled_verified" CHECK (
  NOT "enabled"
  OR ("status" = 'VERIFIED' AND "verifiedConfigVersion" IS NOT NULL
    AND "verifiedConfigVersion" = "configVersion")
);
-- AES-256-GCM: all secret parts together, 96-bit IV, 128-bit tag.
ALTER TABLE "NotificationChannelConfig" ADD CONSTRAINT "NotificationChannelConfig_secret_parts" CHECK (
  ("secretCiphertext" IS NULL AND "secretIv" IS NULL AND "secretAuthTag" IS NULL AND "secretKeyVersion" IS NULL)
  OR (
    "secretCiphertext" IS NOT NULL AND "secretIv" IS NOT NULL AND "secretAuthTag" IS NOT NULL
    AND "secretKeyVersion" IS NOT NULL
    AND octet_length("secretIv") = 12 AND octet_length("secretAuthTag") = 16
    AND "secretKeyVersion" > 0
  )
);
ALTER TABLE "NotificationChannelConfig" ADD CONSTRAINT "NotificationChannelConfig_external_only" CHECK (
  "channel" IN ('SMS', 'WHATSAPP')
);

-- 3. Row level security ----------------------------------------------------------------------

ALTER TABLE "NotificationEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationDelivery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationPreference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationSectionSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationChannelSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "NotificationChannelConfig" ENABLE ROW LEVEL SECURITY;
