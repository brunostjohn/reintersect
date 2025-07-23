-- CreateTable
CREATE TABLE "TeamMessageBoardPostCommentReaction" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByMemberId" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardPostCommentReaction_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentReaction" ADD CONSTRAINT "TeamMessageBoardPostCommentReaction_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostCommentReaction" ADD CONSTRAINT "TeamMessageBoardPostCommentReaction_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
