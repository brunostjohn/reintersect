-- DropIndex
DROP INDEX "ReferenceContext_commentId_idx";

-- AlterTable
ALTER TABLE "ReferenceContext" ALTER COLUMN "postId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceContext_commentId_externalRef_key" ON "ReferenceContext"("commentId", "externalRef");
