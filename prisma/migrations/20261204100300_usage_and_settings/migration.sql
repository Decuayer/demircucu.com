-- Community phase 4/7, quotas and limits. Daily counters use the Europe/Istanbul calendar day,
-- computed by the database. PlatformSettings holds one row with the approved defaults.

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "UsageMetric" AS ENUM ('POSTS_SUBMITTED', 'REVISIONS_SUBMITTED', 'IMAGES_UPLOADED', 'IMAGE_BYTES_UPLOADED');

-- CreateTable
CREATE TABLE "UsageCounter" (
    "userId" TEXT NOT NULL,
    "metric" "UsageMetric" NOT NULL,
    "day" DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'Europe/Istanbul'::text))::date,
    "value" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "UsageCounter_pkey" PRIMARY KEY ("userId","metric","day")
);

-- CreateTable
CREATE TABLE "PlatformSettings" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "dailyPostSubmissions" INTEGER NOT NULL DEFAULT 3,
    "maxPendingItems" INTEGER NOT NULL DEFAULT 5,
    "dailyRevisionSubmissions" INTEGER NOT NULL DEFAULT 10,
    "titleMaxLength" INTEGER NOT NULL DEFAULT 120,
    "excerptMaxLength" INTEGER NOT NULL DEFAULT 300,
    "contentMaxChars" INTEGER NOT NULL DEFAULT 60000,
    "maxImagesPerPost" INTEGER NOT NULL DEFAULT 15,
    "maxImageBytes" INTEGER NOT NULL DEFAULT 5242880,
    "dailyImageCount" INTEGER NOT NULL DEFAULT 30,
    "dailyImageBytes" BIGINT NOT NULL DEFAULT 52428800,
    "storageQuotaBytes" BIGINT NOT NULL DEFAULT 209715200,
    "autosaveMinIntervalSeconds" INTEGER NOT NULL DEFAULT 10,
    "usernameCooldownDays" INTEGER NOT NULL DEFAULT 30,
    "unusedImageAgeDays" INTEGER NOT NULL DEFAULT 30,
    "auditRetentionMonths" INTEGER NOT NULL DEFAULT 12,
    "notificationGroupMinutes" INTEGER NOT NULL DEFAULT 15,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "PlatformSettings_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "UsageCounter" ADD CONSTRAINT "UsageCounter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Constraints and the settings row ---------------------------------------------------------

ALTER TABLE "UsageCounter" ADD CONSTRAINT "UsageCounter_value_nonnegative" CHECK ("value" >= 0);

ALTER TABLE "PlatformSettings" ADD CONSTRAINT "PlatformSettings_single_row" CHECK ("id" = 'main');
ALTER TABLE "PlatformSettings" ADD CONSTRAINT "PlatformSettings_positive" CHECK (
  "dailyPostSubmissions" > 0 AND "maxPendingItems" > 0 AND "dailyRevisionSubmissions" > 0
  AND "titleMaxLength" > 0 AND "excerptMaxLength" > 0 AND "contentMaxChars" > 0
  AND "maxImagesPerPost" > 0 AND "maxImageBytes" > 0 AND "dailyImageCount" > 0
  AND "dailyImageBytes" > 0 AND "storageQuotaBytes" > 0 AND "autosaveMinIntervalSeconds" > 0
  AND "usernameCooldownDays" > 0 AND "unusedImageAgeDays" > 0 AND "auditRetentionMonths" > 0
  AND "notificationGroupMinutes" > 0
);

INSERT INTO "PlatformSettings" ("id", "updatedAt") VALUES ('main', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- 3. Row level security ----------------------------------------------------------------------

ALTER TABLE "UsageCounter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlatformSettings" ENABLE ROW LEVEL SECURITY;
