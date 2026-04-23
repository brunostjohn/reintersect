-- CreateTable
CREATE TABLE "TeamMessageBoardPostTopCommenter" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamMessageBoardPostTopCommenter_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostTopCommenter_postId_idx" ON "TeamMessageBoardPostTopCommenter"("postId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostTopCommenter_postId_rank_key" ON "TeamMessageBoardPostTopCommenter"("postId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostTopCommenter_postId_memberId_key" ON "TeamMessageBoardPostTopCommenter"("postId", "memberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_postId_authorId_idx" ON "TeamMessageBoardPostComment"("postId", "authorId");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostTopCommenter" ADD CONSTRAINT "TeamMessageBoardPostTopCommenter_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostTopCommenter" ADD CONSTRAINT "TeamMessageBoardPostTopCommenter_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
