-- CreateEnum
CREATE TYPE "TeamMessageBoardPostEventKind" AS ENUM ('reply', 'postMentioned');

-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "actorMemberId" TEXT,
ADD COLUMN     "kind" "TeamMessageBoardPostEventKind" NOT NULL DEFAULT 'reply',
ADD COLUMN     "sourceCommentId" TEXT,
ADD COLUMN     "sourcePostId" TEXT;

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_sourcePostId_idx" ON "TeamMessageBoardPostEvent"("sourcePostId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_sourceCommentId_idx" ON "TeamMessageBoardPostEvent"("sourceCommentId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_actorMemberId_idx" ON "TeamMessageBoardPostEvent"("actorMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostEvent_rootPostId_kind_sourcePostId_key" ON "TeamMessageBoardPostEvent"("rootPostId", "kind", "sourcePostId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_sourcePostId_fkey" FOREIGN KEY ("sourcePostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_sourceCommentId_fkey" FOREIGN KEY ("sourceCommentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_actorMemberId_fkey" FOREIGN KEY ("actorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
