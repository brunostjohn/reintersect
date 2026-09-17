-- AlterTable
ALTER TABLE "AgentMemory" ADD COLUMN     "retiredAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "consolidatedAt" TIMESTAMP(3);
