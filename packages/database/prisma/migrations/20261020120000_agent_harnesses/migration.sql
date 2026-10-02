-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AgentTaskKind" ADD VALUE 'Subagent';
ALTER TYPE "AgentTaskKind" ADD VALUE 'BackgroundCommand';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AgentConversationPanelTabKind" ADD VALUE 'activity';
ALTER TYPE "AgentConversationPanelTabKind" ADD VALUE 'subagent';
ALTER TYPE "AgentConversationPanelTabKind" ADD VALUE 'commandTerminal';

UPDATE "MemberAgentConversation" SET "conversationType" = 'reintersect' WHERE "conversationType" IS NULL;

-- AlterTable
ALTER TABLE "MemberAgentConversation" DROP COLUMN "harnessState",
ALTER COLUMN "conversationType" SET NOT NULL,
ALTER COLUMN "conversationType" SET DEFAULT 'reintersect';

-- AlterTable
ALTER TABLE "MemberAgentConversationTask" ADD COLUMN     "activity" TEXT,
ADD COLUMN     "assistantMessageId" TEXT,
ADD COLUMN     "toolCallId" TEXT;

-- AlterTable
ALTER TABLE "MemberAgentConversationPanelTab" ADD COLUMN     "targetId" TEXT;

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingCommand" ADD COLUMN     "interactive" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "MemberAgentConversationTaskPartChunk" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "cursor" INTEGER NOT NULL,
    "parts" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationTaskPartChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationTaskOutputChunk" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "cursor" INTEGER NOT NULL,
    "stream" "AgentCodingCommandOutputStream" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationTaskOutputChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationHarnessSession" (
    "conversationId" TEXT NOT NULL,
    "harnessSessionId" TEXT NOT NULL,
    "resumeState" JSONB,
    "instructions" TEXT NOT NULL,
    "toolSpecs" JSONB NOT NULL,
    "deliveredThrough" TEXT,
    "contextDigest" TEXT,
    "backupKey" TEXT,
    "backupAt" TIMESTAMP(3),
    "recallTokenHash" TEXT,
    "recallTokenMemberId" TEXT,
    "recallTokenExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationHarnessSession_pkey" PRIMARY KEY ("conversationId")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentTaskPartChunk_taskId_cursor_key" ON "MemberAgentConversationTaskPartChunk"("taskId", "cursor");

-- CreateIndex
CREATE UNIQUE INDEX "AgentTaskOutputChunk_taskId_cursor_key" ON "MemberAgentConversationTaskOutputChunk"("taskId", "cursor");

-- CreateIndex
CREATE UNIQUE INDEX "HarnessSession_harnessSessionId_key" ON "MemberAgentConversationHarnessSession"("harnessSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "HarnessSession_recallTokenHash_key" ON "MemberAgentConversationHarnessSession"("recallTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "AgentTask_conversationId_toolCallId_key" ON "MemberAgentConversationTask"("conversationId", "toolCallId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTaskPartChunk" ADD CONSTRAINT "AgentTaskPartChunk_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "MemberAgentConversationTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationTaskOutputChunk" ADD CONSTRAINT "AgentTaskOutputChunk_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "MemberAgentConversationTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationHarnessSession" ADD CONSTRAINT "HarnessSession_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
