-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'codingSession';

-- CreateEnum
CREATE TYPE "AgentCodingSessionHost" AS ENUM ('claudeCode', 'cursor', 'codex', 'opencode', 'other');

-- CreateEnum
CREATE TYPE "AgentCodingSessionEventRole" AS ENUM ('person', 'agent', 'evidence');

-- CreateTable
CREATE TABLE "AgentCodingSession" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "host" "AgentCodingSessionHost" NOT NULL,
    "hostSessionId" TEXT NOT NULL,
    "repositoryId" TEXT,
    "repositoryFullName" TEXT,
    "branch" TEXT,
    "lastEventAt" TIMESTAMP(3) NOT NULL,
    "extractedThroughSeq" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentCodingSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentCodingSessionEvent" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" "AgentCodingSessionEventRole" NOT NULL,
    "text" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentCodingSessionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgentCodingSession_host_session_key" ON "AgentCodingSession"("organizationId", "memberId", "host", "hostSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "AgentCodingSessionEvent_sessionId_seq_key" ON "AgentCodingSessionEvent"("sessionId", "seq");

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "codingSessionId" TEXT;

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_codingSessionId_idx" ON "AgentMemoryProvenance"("codingSessionId");

-- AddForeignKey
ALTER TABLE "AgentCodingSession" ADD CONSTRAINT "AgentCodingSession_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentCodingSession" ADD CONSTRAINT "AgentCodingSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentCodingSessionEvent" ADD CONSTRAINT "AgentCodingSessionEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AgentCodingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_codingSessionId_fkey" FOREIGN KEY ("codingSessionId") REFERENCES "AgentCodingSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
