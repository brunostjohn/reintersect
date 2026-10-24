SET LOCAL lock_timeout = '5s';
-- AlterTable
ALTER TABLE "CircleAgentAction" ADD COLUMN     "participantMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "CircleAgentTurn" ADD COLUMN     "connectionMemberId" TEXT,
ADD COLUMN     "origin" JSONB,
ADD COLUMN     "plannedPostId" TEXT,
ADD COLUMN     "teamId" TEXT,
ALTER COLUMN "postId" DROP NOT NULL,
ALTER COLUMN "triggeredByMemberId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "CircleAgentTurn_teamId_createdAt_idx" ON "CircleAgentTurn"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "CircleAgentTurn_connectionMemberId_idx" ON "CircleAgentTurn"("connectionMemberId");

-- AddForeignKey
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_connectionMemberId_fkey" FOREIGN KEY ("connectionMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- db-object CircleAgentTurn_requester_check sha256:38367fdd54a0d11b699916775306c2ea9bf1765444c752fda1d535e298a05117
ALTER TABLE "CircleAgentTurn" DROP CONSTRAINT IF EXISTS "CircleAgentTurn_requester_check";
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_requester_check" CHECK (("trigger" IN ('explicit', 'implicit', 'checkBack')) = ("triggeredByMemberId" IS NOT NULL));

-- db-object CircleAgentTurn_anchor_check sha256:96574536252340a80cf7983ab22f3e198ce8a02996276dd85360631cf533f6af
ALTER TABLE "CircleAgentTurn" DROP CONSTRAINT IF EXISTS "CircleAgentTurn_anchor_check";
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_anchor_check" CHECK ("postId" IS NOT NULL OR "teamId" IS NOT NULL);
