-- Community phase 2/7, blog. Additive (expand): the legacy `published` column stays until the
-- contract migration and is kept equal to `status = 'PUBLISHED'` by a trigger, so the running
-- release (which writes `published`) and the new code (which writes `status`) agree.
--
--   1. Generated DDL: post kind, language, status and review fields, nullable text columns,
--      BlogPostRevision, author foreign key.
--   2. Backfill: published -> PUBLISHED (publishedAt = createdAt), others DRAFT; author ids
--      without a profile become NULL (none in production on 2026-12-04).
--   3. Constraints and the status sync trigger.
--   4. Row level security on the new table.

-- 1. Generated DDL ---------------------------------------------------------------------------

-- CreateEnum
CREATE TYPE "BlogPostKind" AS ENUM ('OWNER', 'COMMUNITY');

-- CreateEnum
CREATE TYPE "ContentLanguage" AS ENUM ('TR', 'EN');

-- CreateEnum
CREATE TYPE "BlogPostStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'PUBLISHED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RevisionStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "BlogPost" ADD COLUMN     "contentJson" JSONB,
ADD COLUMN     "firstSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "kind" "BlogPostKind" NOT NULL DEFAULT 'OWNER',
ADD COLUMN     "language" "ContentLanguage",
ADD COLUMN     "lastAutosavedAt" TIMESTAMP(3),
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "reviewNote" VARCHAR(2000),
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "reviewedById" TEXT,
ADD COLUMN     "status" "BlogPostStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ALTER COLUMN "titleTr" DROP NOT NULL,
ALTER COLUMN "titleEn" DROP NOT NULL,
ALTER COLUMN "excerptTr" DROP NOT NULL,
ALTER COLUMN "excerptEn" DROP NOT NULL,
ALTER COLUMN "contentTr" DROP NOT NULL,
ALTER COLUMN "contentEn" DROP NOT NULL,
ALTER COLUMN "authorId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "BlogPostRevision" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "authorId" TEXT,
    "status" "RevisionStatus" NOT NULL DEFAULT 'DRAFT',
    "title" VARCHAR(120) NOT NULL,
    "excerpt" VARCHAR(300) NOT NULL,
    "contentJson" JSONB NOT NULL,
    "contentHtml" TEXT NOT NULL,
    "coverPath" TEXT,
    "tagIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" VARCHAR(2000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlogPostRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BlogPostRevision_status_submittedAt_idx" ON "BlogPostRevision"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "BlogPostRevision_authorId_status_idx" ON "BlogPostRevision"("authorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BlogPostRevision_postId_number_key" ON "BlogPostRevision"("postId", "number");

-- CreateIndex
CREATE INDEX "BlogPost_status_publishedAt_idx" ON "BlogPost"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "BlogPost_authorId_status_idx" ON "BlogPost"("authorId", "status");

-- CreateIndex
CREATE INDEX "BlogPost_kind_status_publishedAt_idx" ON "BlogPost"("kind", "status", "publishedAt");

-- AddForeignKey
ALTER TABLE "BlogPostRevision" ADD CONSTRAINT "BlogPostRevision_postId_fkey" FOREIGN KEY ("postId") REFERENCES "BlogPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlogPostRevision" ADD CONSTRAINT "BlogPostRevision_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BlogPostRevision" ADD CONSTRAINT "BlogPostRevision_coverPath_fkey" FOREIGN KEY ("coverPath") REFERENCES "MediaFile"("path") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. Backfill --------------------------------------------------------------------------------

UPDATE "BlogPost" SET
  "status" = CASE WHEN "published" THEN 'PUBLISHED'::"BlogPostStatus" ELSE 'DRAFT'::"BlogPostStatus" END,
  "publishedAt" = CASE WHEN "published" THEN "createdAt" END;

-- Runs before the foreign key below exists.
UPDATE "BlogPost" b SET "authorId" = NULL
WHERE "authorId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Profile" p WHERE p.id = b."authorId");

-- AddForeignKey (after the orphan cleanup above)
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Constraints and status sync -------------------------------------------------------------

-- Owner posts are bilingual; community posts carry their own language only. Drafts store ''
-- for fields not written yet; submission checks that they are filled. Every branch is written
-- to give true or false, never NULL (a NULL result would let the row through).
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_language_content" CHECK (
  CASE
    WHEN "language" IS NULL THEN
      "titleTr" IS NOT NULL AND "titleEn" IS NOT NULL
      AND "excerptTr" IS NOT NULL AND "excerptEn" IS NOT NULL
      AND "contentTr" IS NOT NULL AND "contentEn" IS NOT NULL
    WHEN "language" = 'TR' THEN
      "titleTr" IS NOT NULL AND "excerptTr" IS NOT NULL AND "contentTr" IS NOT NULL
    ELSE
      "titleEn" IS NOT NULL AND "excerptEn" IS NOT NULL AND "contentEn" IS NOT NULL
  END
);
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_community_language" CHECK (
  "kind" = 'OWNER' OR "language" IS NOT NULL
);
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_published_at" CHECK (
  "status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL
);
ALTER TABLE "BlogPost" ADD CONSTRAINT "BlogPost_published_matches_status" CHECK (
  "published" = ("status" = 'PUBLISHED')
);
ALTER TABLE "BlogPostRevision" ADD CONSTRAINT "BlogPostRevision_number_positive" CHECK ("number" > 0);

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

-- Whichever of the two columns a statement changed wins; `status` wins when both changed.
-- Unpublishing through the legacy flag gives DRAFT (owner posts) or ARCHIVED (community posts).
CREATE OR REPLACE FUNCTION app_private.blog_post_status_sync()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $fn$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."published" OR NEW."status" = 'PUBLISHED' THEN
      NEW."published" := true;
      NEW."status" := 'PUBLISHED';
    END IF;
  ELSIF NEW."status" IS DISTINCT FROM OLD."status" THEN
    NEW."published" := (NEW."status" = 'PUBLISHED');
  ELSIF NEW."published" IS DISTINCT FROM OLD."published" THEN
    NEW."status" := CASE
      WHEN NEW."published" THEN 'PUBLISHED'::public."BlogPostStatus"
      WHEN NEW."kind" = 'COMMUNITY' THEN 'ARCHIVED'::public."BlogPostStatus"
      ELSE 'DRAFT'::public."BlogPostStatus"
    END;
  END IF;
  IF NEW."status" = 'PUBLISHED' AND NEW."publishedAt" IS NULL THEN
    NEW."publishedAt" := now() AT TIME ZONE 'UTC';
  END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION app_private.blog_post_status_sync() FROM PUBLIC;

CREATE TRIGGER blog_post_status_sync
  BEFORE INSERT OR UPDATE OF "status", "published", "publishedAt" ON "BlogPost"
  FOR EACH ROW EXECUTE FUNCTION app_private.blog_post_status_sync();

-- 4. Row level security ----------------------------------------------------------------------

ALTER TABLE "BlogPostRevision" ENABLE ROW LEVEL SECURITY;
