-- CreateEnum
CREATE TYPE "AgentInitiationTrigger" AS ENUM ('commitment_due', 'work_fact_conflict', 'core_fact_expiring');

-- CreateEnum
CREATE TYPE "AgentInitiationStatus" AS ENUM ('pending', 'opened', 'skipped', 'failed');

-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'connector';

-- AlterTable
ALTER TABLE "AgentMemory" ADD COLUMN     "dueAt" TIMESTAMP(3),
ADD COLUMN     "tag" TEXT;

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "externalRef" TEXT,
ADD COLUMN     "externalUrl" TEXT;

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "relevance" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "AgentMemoryContradiction" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT,
    "previousMemoryId" TEXT NOT NULL,
    "newMemoryId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "AgentMemoryContradiction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentInitiation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "dayLocal" TEXT NOT NULL,
    "trigger" "AgentInitiationTrigger" NOT NULL,
    "status" "AgentInitiationStatus" NOT NULL,
    "memoryIds" TEXT[],
    "conversationId" TEXT,
    "skipReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentInitiation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkspaceIntegrationCircleLink" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalId" TEXT NOT NULL,
    "externalName" TEXT,
    "commentBack" BOOLEAN NOT NULL DEFAULT true,
    "historyDays" INTEGER,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceIntegrationCircleLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentMemoryContradiction_memberId_consumedAt_createdAt_idx" ON "AgentMemoryContradiction"("memberId", "consumedAt", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "MemberAgentInitiation_organizationId_dayLocal_status_idx" ON "MemberAgentInitiation"("organizationId", "dayLocal", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentInitiation_memberId_dayLocal_key" ON "MemberAgentInitiation"("memberId", "dayLocal");

-- CreateIndex
CREATE INDEX "WorkspaceIntegrationCircleLink_organizationId_provider_exte_idx" ON "WorkspaceIntegrationCircleLink"("organizationId", "provider", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceIntegrationCircleLink_teamId_provider_externalId_key" ON "WorkspaceIntegrationCircleLink"("teamId", "provider", "externalId");

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_dueAt_idx" ON "AgentMemory"("organizationId", "dueAt");

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_validUntil_idx" ON "AgentMemory"("organizationId", "validUntil");

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_scopeKey_tag_idx" ON "AgentMemory"("organizationId", "scopeKey", "tag");

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_externalRef_idx" ON "AgentMemoryProvenance"("externalRef");

-- CreateIndex
CREATE INDEX "Notification_memberId_isRead_relevance_idx" ON "Notification"("memberId", "isRead", "relevance");

-- AddForeignKey
ALTER TABLE "AgentMemoryContradiction" ADD CONSTRAINT "AgentMemoryContradiction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryContradiction" ADD CONSTRAINT "AgentMemoryContradiction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryContradiction" ADD CONSTRAINT "AgentMemoryContradiction_previousMemoryId_fkey" FOREIGN KEY ("previousMemoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryContradiction" ADD CONSTRAINT "AgentMemoryContradiction_newMemoryId_fkey" FOREIGN KEY ("newMemoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentInitiation" ADD CONSTRAINT "MemberAgentInitiation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentInitiation" ADD CONSTRAINT "MemberAgentInitiation_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentInitiation" ADD CONSTRAINT "MemberAgentInitiation_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceIntegrationCircleLink" ADD CONSTRAINT "WorkspaceIntegrationCircleLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceIntegrationCircleLink" ADD CONSTRAINT "WorkspaceIntegrationCircleLink_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
