-- AlterEnum
ALTER TYPE "AgentInitiationTrigger" ADD VALUE 'memory_clarification';

-- AlterTable
ALTER TABLE "MemberAgentInitiation" ALTER COLUMN "dayLocal" DROP NOT NULL,
ADD COLUMN     "subjectKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentInitiation_memberId_subjectKey_key" ON "MemberAgentInitiation"("memberId", "subjectKey");
