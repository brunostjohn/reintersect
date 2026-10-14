-- CreateTable
CREATE TABLE "AppStreamLogEntry" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "appStreamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "commentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppStreamLogEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppStreamLogEntry_commentId_key" ON "AppStreamLogEntry"("commentId");

-- CreateIndex
CREATE INDEX "AppStreamLogEntry_teamId_id_idx" ON "AppStreamLogEntry"("teamId", "id");

-- CreateIndex
CREATE INDEX "AppStreamLogEntry_teamId_appStreamId_id_idx" ON "AppStreamLogEntry"("teamId", "appStreamId", "id");

-- CreateIndex
CREATE INDEX "AppStreamLogEntry_postId_idx" ON "AppStreamLogEntry"("postId");

-- AddForeignKey
ALTER TABLE "AppStreamLogEntry" ADD CONSTRAINT "AppStreamLogEntry_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamLogEntry" ADD CONSTRAINT "AppStreamLogEntry_appStreamId_fkey" FOREIGN KEY ("appStreamId") REFERENCES "AppStream"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamLogEntry" ADD CONSTRAINT "AppStreamLogEntry_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppStreamLogEntry" ADD CONSTRAINT "AppStreamLogEntry_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
