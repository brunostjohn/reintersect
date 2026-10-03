-- AlterEnum
ALTER TYPE "AgentConversationPanelTabKind" ADD VALUE 'browser';

-- AlterTable
ALTER TABLE "MemberAgentConversationPanelTab" ADD COLUMN "path" TEXT;
