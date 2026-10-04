-- DropForeignKey
ALTER TABLE "MemberAgentConversationTaskPartChunk" DROP CONSTRAINT "AgentTaskPartChunk_taskId_fkey";

-- DropTable
DROP TABLE "MemberAgentConversationTaskPartChunk";
