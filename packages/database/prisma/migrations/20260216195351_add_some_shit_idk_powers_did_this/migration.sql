-- AlterTable
ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber" ADD COLUMN     "lastSeenSubreplyId" TEXT,
ADD COLUMN     "lastSeenSubreplyTime" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "TeamMessageBoardPostSubscriber" ADD COLUMN     "lastSeenReplyId" TEXT,
ADD COLUMN     "lastSeenReplyTime" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentThreadSubscriber_lastSeenSubrepl_idx" ON "TeamMessageBoardPostCommentThreadSubscriber"("lastSeenSubreplyId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_lastSeenReplyId_idx" ON "TeamMessageBoardPostSubscriber"("lastSeenReplyId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostSubscriber" ADD CONSTRAINT "TeamMessageBoardPostSubscriber_lastSeenReplyId_fkey" FOREIGN KEY ("lastSeenReplyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber" ADD CONSTRAINT "TeamMessageBoardPostCommentThreadSubscriber_lastSeenSubrep_fkey" FOREIGN KEY ("lastSeenSubreplyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
