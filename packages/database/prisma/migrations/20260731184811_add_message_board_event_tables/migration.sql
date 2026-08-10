-- CreateTable
CREATE TABLE "TeamMessageBoardPostEvent" (
    "id" TEXT NOT NULL,
    "rootPostId" TEXT NOT NULL,
    "parentId" TEXT,
    "sortPath" TEXT NOT NULL,
    "replyId" TEXT,

    CONSTRAINT "TeamMessageBoardPostEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMessageBoardEvent" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT,
    "sortPath" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostEvent_replyId_key" ON "TeamMessageBoardPostEvent"("replyId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_rootPostId_sortPath_idx" ON "TeamMessageBoardPostEvent"("rootPostId", "sortPath");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostEvent_parentId_idx" ON "TeamMessageBoardPostEvent"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardEvent_postId_key" ON "TeamMessageBoardEvent"("postId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardEvent_teamId_sortPath_idx" ON "TeamMessageBoardEvent"("teamId", "sortPath");

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_rootPostId_fkey" FOREIGN KEY ("rootPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TeamMessageBoardPostEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardEvent" ADD CONSTRAINT "TeamMessageBoardEvent_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardEvent" ADD CONSTRAINT "TeamMessageBoardEvent_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
