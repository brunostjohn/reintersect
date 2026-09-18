-- AlterEnum
ALTER TYPE "TeamMessageBoardPostEventKind" ADD VALUE 'postResolved';

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "decisionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostEvent_decisionId_key" ON "TeamMessageBoardPostEvent"("decisionId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeamMessageBoardPostDecision"("id") ON DELETE SET NULL ON UPDATE CASCADE;
