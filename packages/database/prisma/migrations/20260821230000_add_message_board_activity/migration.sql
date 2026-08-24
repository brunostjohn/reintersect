ALTER TABLE "Team" ADD COLUMN "latestActivityId" TEXT;

ALTER TABLE "TeamMember" ADD COLUMN "lastSeenActivityId" TEXT;

ALTER TABLE "TeamMessageBoardEvent" ADD COLUMN "activitySortPath" TEXT;

CREATE TABLE "TeamMessageBoardActivity" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "teamId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "replyId" TEXT,
    "actorMemberId" TEXT NOT NULL,

    CONSTRAINT "TeamMessageBoardActivity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TeamMessageBoardEvent_teamId_activitySortPath_id_idx" ON "TeamMessageBoardEvent"("teamId", "activitySortPath" DESC, "id");

CREATE INDEX "TeamMessageBoardActivity_teamId_id_idx" ON "TeamMessageBoardActivity"("teamId", "id" DESC);

CREATE INDEX "TeamMessageBoardActivity_postId_id_idx" ON "TeamMessageBoardActivity"("postId", "id" DESC);

CREATE INDEX "TeamMessageBoardActivity_createdAt_idx" ON "TeamMessageBoardActivity"("createdAt");

CREATE UNIQUE INDEX "TeamMessageBoardActivity_replyId_key" ON "TeamMessageBoardActivity"("replyId");

ALTER TABLE "TeamMessageBoardActivity" ADD CONSTRAINT "TeamMessageBoardActivity_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeamMessageBoardActivity" ADD CONSTRAINT "TeamMessageBoardActivity_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeamMessageBoardActivity" ADD CONSTRAINT "TeamMessageBoardActivity_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeamMessageBoardActivity" ADD CONSTRAINT "TeamMessageBoardActivity_actorMemberId_fkey" FOREIGN KEY ("actorMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
