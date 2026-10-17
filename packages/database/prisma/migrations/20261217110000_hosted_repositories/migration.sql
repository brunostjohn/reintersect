-- CreateEnum
CREATE TYPE "HostedRepositoryKind" AS ENUM ('AppSource', 'AgentArtifact');

-- CreateEnum
CREATE TYPE "HostedRepositoryProvider" AS ENUM ('CodeStorage', 'GitHub');

-- CreateEnum
CREATE TYPE "HostedRepositoryStatus" AS ENUM ('Active', 'Moving', 'Moved', 'Retired');

-- AlterTable
ALTER TABLE "App" ADD COLUMN     "sourceRepositoryId" TEXT;

-- CreateTable
CREATE TABLE "HostedRepository" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "createdByMemberId" TEXT,
    "kind" "HostedRepositoryKind" NOT NULL,
    "provider" "HostedRepositoryProvider" NOT NULL,
    "name" TEXT NOT NULL,
    "codeStorageName" TEXT,
    "githubOwner" TEXT,
    "githubName" TEXT,
    "githubRepositoryId" TEXT,
    "defaultBranch" TEXT NOT NULL DEFAULT 'main',
    "headSha" TEXT,
    "lastPushedAt" TIMESTAMP(3),
    "status" "HostedRepositoryStatus" NOT NULL DEFAULT 'Active',
    "moveStartedAt" TIMESTAMP(3),
    "movedAt" TIMESTAMP(3),
    "retiredAt" TIMESTAMP(3),
    "movedToId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HostedRepository_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HostedRepository_codeStorageName_key" ON "HostedRepository"("codeStorageName");

-- CreateIndex
CREATE UNIQUE INDEX "HostedRepository_githubRepositoryId_key" ON "HostedRepository"("githubRepositoryId");

-- CreateIndex
CREATE UNIQUE INDEX "HostedRepository_movedToId_key" ON "HostedRepository"("movedToId");

-- CreateIndex
CREATE INDEX "HostedRepository_organizationId_kind_idx" ON "HostedRepository"("organizationId", "kind");

-- CreateIndex
CREATE INDEX "HostedRepository_createdByMemberId_idx" ON "HostedRepository"("createdByMemberId");

-- CreateIndex
CREATE INDEX "HostedRepository_provider_status_movedAt_idx" ON "HostedRepository"("provider", "status", "movedAt");

-- CreateIndex
CREATE INDEX "HostedRepository_status_moveStartedAt_idx" ON "HostedRepository"("status", "moveStartedAt");

-- CreateIndex
CREATE UNIQUE INDEX "App_sourceRepositoryId_key" ON "App"("sourceRepositoryId");

-- AddForeignKey
ALTER TABLE "App" ADD CONSTRAINT "App_sourceRepositoryId_fkey" FOREIGN KEY ("sourceRepositoryId") REFERENCES "HostedRepository"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostedRepository" ADD CONSTRAINT "HostedRepository_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostedRepository" ADD CONSTRAINT "HostedRepository_createdByMemberId_fkey" FOREIGN KEY ("createdByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostedRepository" ADD CONSTRAINT "HostedRepository_movedToId_fkey" FOREIGN KEY ("movedToId") REFERENCES "HostedRepository"("id") ON DELETE SET NULL ON UPDATE CASCADE;
