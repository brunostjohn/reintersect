-- CreateEnum
CREATE TYPE "AgentConversationPanelTabKind" AS ENUM ('terminal');

-- CreateTable
CREATE TABLE "MemberAgentConversationPanelTab" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "kind" "AgentConversationPanelTabKind" NOT NULL,
    "title" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationPanelTab_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PanelTab_memberId_conversationId_position_idx" ON "MemberAgentConversationPanelTab"("memberId", "conversationId", "position");

-- CreateIndex
CREATE INDEX "PanelTab_conversationId_idx" ON "MemberAgentConversationPanelTab"("conversationId");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationPanelTab" ADD CONSTRAINT "PanelTab_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationPanelTab" ADD CONSTRAINT "PanelTab_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingSandbox" ADD COLUMN "terminalIdleUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingSandbox" ADD COLUMN "wakeFailedAt" TIMESTAMP(3);
