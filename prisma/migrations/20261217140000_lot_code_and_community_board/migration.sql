-- Incoming lot tags and the staff-managed community board.
-- Additive only. Do not apply this migration to production, preview, or any
-- other live database until the release is accepted. This pull request does
-- not run it and does not change DATABASE_URL, CRON_SECRET, or
-- MEMBERSHIP_POINTS_OPEN.
--
-- InventoryLot.lotCode is an optional per-batch tag. Selling price stays on
-- ProductVariant. Community posts are empty until staff publish them.

-- AlterTable
ALTER TABLE "InventoryLot" ADD COLUMN "lotCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "InventoryLot_lotCode_key" ON "InventoryLot"("lotCode");

-- CreateTable
CREATE TABLE "CommunityPost" (
    "id" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityPhoto" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "alt" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CommunityPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunityPost_published_createdAt_idx" ON "CommunityPost"("published", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityPhoto_postId_sortOrder_idx" ON "CommunityPhoto"("postId", "sortOrder");

-- AddForeignKey
ALTER TABLE "CommunityPhoto" ADD CONSTRAINT "CommunityPhoto_postId_fkey" FOREIGN KEY ("postId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
