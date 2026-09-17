-- CreateEnum
CREATE TYPE "AgentMemorySalience" AS ENUM ('core', 'useful', 'detail');

-- CreateEnum
CREATE TYPE "AgentMemoryEntityType" AS ENUM ('person', 'organisation', 'system', 'repository', 'project', 'product', 'place', 'document', 'other');

-- AlterTable
ALTER TABLE "AgentMemory" ADD COLUMN     "lastUsedAt" TIMESTAMP(3),
ADD COLUMN     "recentUses" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[],
ADD COLUMN     "salience" "AgentMemorySalience" NOT NULL DEFAULT 'useful',
ADD COLUMN     "usageIndexedAt" TIMESTAMP(3),
ADD COLUMN     "useCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "AgentMemoryScopeProfile" ADD COLUMN     "summarizedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AgentMemoryEntity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "type" "AgentMemoryEntityType" NOT NULL,
    "memberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentMemoryEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentMemoryRelation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "memoryId" TEXT NOT NULL,
    "subjectNormalized" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "objectNormalized" TEXT NOT NULL,
    "objectName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersededAt" TIMESTAMP(3),
    "forgottenAt" TIMESTAMP(3),

    CONSTRAINT "AgentMemoryRelation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentMemoryEntity_organizationId_normalizedName_idx" ON "AgentMemoryEntity"("organizationId", "normalizedName");

-- CreateIndex
CREATE INDEX "AgentMemoryEntity_organizationId_scopeKey_normalizedName_idx" ON "AgentMemoryEntity"("organizationId", "scopeKey", "normalizedName");

-- CreateIndex
CREATE INDEX "AgentMemoryEntity_memberId_idx" ON "AgentMemoryEntity"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemoryEntity_memoryId_normalizedName_key" ON "AgentMemoryEntity"("memoryId", "normalizedName");

-- CreateIndex
CREATE INDEX "AgentMemoryRelation_organizationId_scopeKey_subjectNormaliz_idx" ON "AgentMemoryRelation"("organizationId", "scopeKey", "subjectNormalized");

-- CreateIndex
CREATE INDEX "AgentMemoryRelation_organizationId_scopeKey_objectNormalize_idx" ON "AgentMemoryRelation"("organizationId", "scopeKey", "objectNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemoryRelation_memoryId_subjectNormalized_relation_obj_key" ON "AgentMemoryRelation"("memoryId", "subjectNormalized", "relation", "objectNormalized");

-- CreateIndex
CREATE INDEX "AgentMemory_organizationId_scopeKey_lastUsedAt_idx" ON "AgentMemory"("organizationId", "scopeKey", "lastUsedAt");

-- AddForeignKey
ALTER TABLE "AgentMemoryEntity" ADD CONSTRAINT "AgentMemoryEntity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryEntity" ADD CONSTRAINT "AgentMemoryEntity_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryEntity" ADD CONSTRAINT "AgentMemoryEntity_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryRelation" ADD CONSTRAINT "AgentMemoryRelation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryRelation" ADD CONSTRAINT "AgentMemoryRelation_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
