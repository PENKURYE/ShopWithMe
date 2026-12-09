-- v1.8: reviews from verified buyers. The Review table was empty in both databases (2026-12-10).
-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Review_productId_hiddenAt_createdAt_idx" ON "Review"("productId", "hiddenAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Review_productId_authorId_key" ON "Review"("productId", "authorId");

