-- CreateEnum
CREATE TYPE "AgentMemoryEntityAliasSource" AS ENUM ('extraction', 'manual');

-- CreateTable
CREATE TABLE "AgentMemoryEntityAlias" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scopeKey" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "aliasNormalized" TEXT NOT NULL,
    "canonicalName" TEXT NOT NULL,
    "canonicalNormalized" TEXT NOT NULL,
    "memberId" TEXT,
    "memoryId" TEXT,
    "source" "AgentMemoryEntityAliasSource" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentMemoryEntityAlias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentMemoryEntityAlias_organizationId_scopeKey_aliasNormali_key" ON "AgentMemoryEntityAlias"("organizationId", "scopeKey", "aliasNormalized");

-- CreateIndex
CREATE INDEX "AgentMemoryEntityAlias_organizationId_scopeKey_canonicalNor_idx" ON "AgentMemoryEntityAlias"("organizationId", "scopeKey", "canonicalNormalized");

-- CreateIndex
CREATE INDEX "AgentMemoryEntityAlias_memoryId_idx" ON "AgentMemoryEntityAlias"("memoryId");

-- CreateIndex
CREATE INDEX "AgentMemoryEntityAlias_memberId_idx" ON "AgentMemoryEntityAlias"("memberId");

-- AddForeignKey
ALTER TABLE "AgentMemoryEntityAlias" ADD CONSTRAINT "AgentMemoryEntityAlias_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryEntityAlias" ADD CONSTRAINT "AgentMemoryEntityAlias_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryEntityAlias" ADD CONSTRAINT "AgentMemoryEntityAlias_memoryId_fkey" FOREIGN KEY ("memoryId") REFERENCES "AgentMemory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
