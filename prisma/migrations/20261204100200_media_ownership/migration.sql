-- Community phase 3/7, media ownership. Every existing file becomes ADMIN scope ("admin" owner
-- key). Content-hash deduplication is now per owner: a user uploading the same bytes as the
-- admin gets their own row and path, never the admin's file.

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "MediaScope" AS ENUM ('ADMIN', 'USER');

-- CreateEnum
CREATE TYPE "MediaPurpose" AS ENUM ('CONTENT', 'AVATAR');

-- AlterEnum
ALTER TYPE "MediaEntityType" ADD VALUE 'BLOG_POST_REVISION';
ALTER TYPE "MediaEntityType" ADD VALUE 'PROFILE';

-- DropIndex
DROP INDEX "MediaFile_contentHash_key";

-- AlterTable
ALTER TABLE "MediaFile" ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "ownerKey" TEXT NOT NULL DEFAULT 'admin',
ADD COLUMN     "purpose" "MediaPurpose" NOT NULL DEFAULT 'CONTENT',
ADD COLUMN     "scope" "MediaScope" NOT NULL DEFAULT 'ADMIN';

-- CreateIndex
CREATE INDEX "MediaFile_scope_ownerId_createdAt_idx" ON "MediaFile"("scope", "ownerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaFile_ownerKey_contentHash_key" ON "MediaFile"("ownerKey", "contentHash");

-- AddForeignKey
ALTER TABLE "MediaFile" ADD CONSTRAINT "MediaFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 2. Constraints -----------------------------------------------------------------------------

-- USER files keep their owner key after the account is deleted (ownerId set to NULL).
ALTER TABLE "MediaFile" ADD CONSTRAINT "MediaFile_owner_consistency" CHECK (
  ("scope" = 'ADMIN' AND "ownerKey" = 'admin' AND "ownerId" IS NULL AND "purpose" = 'CONTENT')
  OR ("scope" = 'USER' AND "ownerKey" <> 'admin' AND ("ownerId" IS NULL OR "ownerKey" = "ownerId"))
);
