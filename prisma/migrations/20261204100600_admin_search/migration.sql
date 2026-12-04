-- Community phase 7/7, admin search and filters: archived contact messages and indexes for the
-- comment and message lists (ILIKE search over these small tables; pg_trgm only if they grow).

-- 1. Generated DDL ---------------------------------------------------------------------------

-- AlterTable
ALTER TABLE "ContactMessage" ADD COLUMN     "archivedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Comment_authorId_createdAt_idx" ON "Comment"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Comment_createdAt_idx" ON "Comment"("createdAt");

-- CreateIndex
CREATE INDEX "ContactMessage_read_archivedAt_createdAt_idx" ON "ContactMessage"("read", "archivedAt", "createdAt");

-- CreateIndex
CREATE INDEX "ContactMessage_createdAt_idx" ON "ContactMessage"("createdAt");


