-- CreateTable
CREATE TABLE "TeamMessageBoardPostReaction" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByMemberId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardPostReaction_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostReaction" ADD CONSTRAINT "TeamMessageBoardPostReaction_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostReaction" ADD CONSTRAINT "TeamMessageBoardPostReaction_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
