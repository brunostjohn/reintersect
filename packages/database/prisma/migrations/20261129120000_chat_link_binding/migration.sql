-- AlterTable
ALTER TABLE "ReferenceOccurrence" ADD COLUMN "teamId" TEXT;

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_replyId_idx" ON "ReferenceOccurrence"("replyId");

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_teamId_createdAt_id_idx" ON "ReferenceOccurrence"("teamId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
