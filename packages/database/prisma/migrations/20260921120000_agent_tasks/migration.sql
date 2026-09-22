-- CreateEnum
CREATE TYPE "AgentTaskKind" AS ENUM ('Command', 'RepositorySetup');

-- CreateEnum
CREATE TYPE "AgentTaskState" AS ENUM ('Running', 'Completed', 'Failed', 'Cancelled', 'Lost');

-- CreateEnum
CREATE TYPE "AgentTaskContinuationState" AS ENUM ('Disabled', 'AwaitingCompletion', 'Pending', 'Claimed', 'Consumed');

-- CreateTable
CREATE TABLE "MemberAgentConversationTask" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "kind" "AgentTaskKind" NOT NULL,
    "description" TEXT NOT NULL,
    "state" "AgentTaskState" NOT NULL DEFAULT 'Running',
    "commandId" TEXT,
    "repositoryId" TEXT,
    "initiatedByMemberId" TEXT,
    "summary" TEXT,
    "continuationState" "AgentTaskContinuationState" NOT NULL DEFAULT 'Disabled',
    "continuationClaimId" TEXT,
    "continuationClaimedAt" TIMESTAMP(3),
    "continuationConsumedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentTask_commandId_key" ON "MemberAgentConversationTask"("commandId");

-- CreateIndex
CREATE INDEX "AgentTask_conversationId_state_idx" ON "MemberAgentConversationTask"("conversationId", "state");

-- CreateIndex
CREATE INDEX "AgentTask_continuationState_finishedAt_idx" ON "MemberAgentConversationTask"("continuationState", "finishedAt");

-- CreateIndex
CREATE INDEX "AgentTask_repositoryId_kind_state_idx" ON "MemberAgentConversationTask"("repositoryId", "kind", "state");

-- CreateIndex
CREATE INDEX "AgentTask_initiatedByMemberId_idx" ON "MemberAgentConversationTask"("initiatedByMemberId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTask" ADD CONSTRAINT "AgentTask_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTask" ADD CONSTRAINT "AgentTask_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "MemberAgentConversationCodingCommand"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTask" ADD CONSTRAINT "AgentTask_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "MemberAgentConversationCodingRepository"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTask" ADD CONSTRAINT "AgentTask_initiatedByMemberId_fkey" FOREIGN KEY ("initiatedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- DropIndex
DROP INDEX "CodingCommand_continuationState_finishedAt_idx";

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingCommand" DROP COLUMN "continuationState",
DROP COLUMN "continuationClaimId",
DROP COLUMN "continuationClaimedAt",
DROP COLUMN "continuationConsumedAt";

-- DropEnum
DROP TYPE "AgentCodingCommandContinuationState";
