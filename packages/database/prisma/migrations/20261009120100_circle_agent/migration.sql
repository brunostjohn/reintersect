-- CreateEnum
CREATE TYPE "CircleAgentTrigger" AS ENUM ('explicit', 'implicit');

-- CreateEnum
CREATE TYPE "CircleAgentTurnStatus" AS ENUM ('pending', 'acting', 'completed');

-- CreateEnum
CREATE TYPE "CircleAgentOutcome" AS ENUM ('answer', 'run', 'decision', 'quiet', 'no_model', 'superseded', 'handoff', 'report', 'failed');

-- CreateEnum
CREATE TYPE "CircleAgentActionKind" AS ENUM ('connection', 'remember', 'forget');

-- CreateEnum
CREATE TYPE "CircleAgentActionEffect" AS ENUM ('read', 'write');

-- CreateEnum
CREATE TYPE "CircleAgentActionStatus" AS ENUM ('started', 'succeeded', 'failed');

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "triggeredByMemberId" TEXT;

-- CreateTable
CREATE TABLE "CircleAgentTurn" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "sourceReplyId" TEXT,
    "threadRootId" TEXT,
    "triggeredByMemberId" TEXT NOT NULL,
    "trigger" "CircleAgentTrigger" NOT NULL,
    "status" "CircleAgentTurnStatus" NOT NULL DEFAULT 'pending',
    "outcome" "CircleAgentOutcome",
    "plan" JSONB,
    "agentReplyId" TEXT NOT NULL,
    "runConversationId" TEXT NOT NULL,
    "decisionRunId" TEXT NOT NULL,
    "resultDecisionId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CircleAgentTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CircleAgentAction" (
    "id" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "kind" "CircleAgentActionKind" NOT NULL,
    "effect" "CircleAgentActionEffect" NOT NULL,
    "toolkit" TEXT,
    "toolName" TEXT NOT NULL,
    "status" "CircleAgentActionStatus" NOT NULL DEFAULT 'started',
    "targetUrl" TEXT,
    "targetRef" TEXT,
    "failureCategory" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "CircleAgentAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CircleAgentTurn_sourceKey_key" ON "CircleAgentTurn"("sourceKey");

-- CreateIndex
CREATE INDEX "CircleAgentTurn_postId_threadRootId_createdAt_idx" ON "CircleAgentTurn"("postId", "threadRootId", "createdAt");

-- CreateIndex
CREATE INDEX "CircleAgentTurn_organizationId_idx" ON "CircleAgentTurn"("organizationId");

-- CreateIndex
CREATE INDEX "CircleAgentTurn_triggeredByMemberId_idx" ON "CircleAgentTurn"("triggeredByMemberId");

-- CreateIndex
CREATE INDEX "CircleAgentAction_turnId_createdAt_idx" ON "CircleAgentAction"("turnId", "createdAt");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostComment_triggeredByMemberId_idx" ON "TeamMessageBoardPostComment"("triggeredByMemberId");

-- AddForeignKey
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentTurn" ADD CONSTRAINT "CircleAgentTurn_triggeredByMemberId_fkey" FOREIGN KEY ("triggeredByMemberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CircleAgentAction" ADD CONSTRAINT "CircleAgentAction_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "CircleAgentTurn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostComment" ADD CONSTRAINT "TeamMessageBoardPostComment_triggeredByMemberId_fkey" FOREIGN KEY ("triggeredByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Pin the actor shape: the agent actor has no member and no stream persona
ALTER TABLE "Actor" DROP CONSTRAINT "Actor_shape_check";

ALTER TABLE "Actor" ADD CONSTRAINT "Actor_shape_check" CHECK (
    ("kind" = 'member' AND "memberId" = "id" AND "appStreamId" IS NULL AND "personaKey" IS NULL)
    OR ("kind" = 'app' AND "memberId" IS NULL AND "appStreamId" IS NOT NULL AND "personaKey" IS NOT NULL)
    OR ("kind" = 'imported' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL AND "displayName" IS NOT NULL)
    OR ("kind" = 'agent' AND "memberId" IS NULL AND "appStreamId" IS NULL AND "personaKey" IS NULL)
);
