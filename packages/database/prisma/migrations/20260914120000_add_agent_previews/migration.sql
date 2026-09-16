-- CreateEnum
CREATE TYPE "AgentCodingPreviewState" AS ENUM ('WaitingForServer', 'Active', 'Stopped', 'Unavailable');

-- CreateEnum
CREATE TYPE "AgentCodingPreviewProtocol" AS ENUM ('http', 'https');

-- AlterEnum
ALTER TYPE "AgentCodingSandboxState" ADD VALUE 'Stopping';

-- AlterTable
ALTER TABLE "MemberAgentConversationCodingSandbox" ADD COLUMN     "previewGatewayOrigin" TEXT,
ADD COLUMN     "previewIdleUntil" TIMESTAMP(3),
ADD COLUMN     "previewMaxUntil" TIMESTAMP(3),
ADD COLUMN     "runtimeSessionId" TEXT;

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingSandboxSecret" (
    "sandboxId" TEXT NOT NULL,
    "ingressSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationCodingSandboxSecret_pkey" PRIMARY KEY ("sandboxId")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingPreview" (
    "id" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "repositoryId" TEXT,
    "commandId" TEXT,
    "port" INTEGER NOT NULL,
    "protocol" "AgentCodingPreviewProtocol" NOT NULL DEFAULT 'http',
    "hostname" TEXT NOT NULL,
    "name" TEXT,
    "runtimeSessionId" TEXT,
    "state" "AgentCodingPreviewState" NOT NULL DEFAULT 'WaitingForServer',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingPreview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CodingPreview_hostname_key" ON "MemberAgentConversationCodingPreview"("hostname");

-- CreateIndex
CREATE INDEX "CodingPreview_repositoryId_idx" ON "MemberAgentConversationCodingPreview"("repositoryId");

-- CreateIndex
CREATE INDEX "CodingPreview_commandId_idx" ON "MemberAgentConversationCodingPreview"("commandId");

-- CreateIndex
CREATE UNIQUE INDEX "CodingPreview_sandboxId_port_key" ON "MemberAgentConversationCodingPreview"("sandboxId", "port");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingSandboxSecret" ADD CONSTRAINT "CodingSandboxSecret_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "MemberAgentConversationCodingSandbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingPreview" ADD CONSTRAINT "CodingPreview_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "MemberAgentConversationCodingSandbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingPreview" ADD CONSTRAINT "CodingPreview_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "MemberAgentConversationCodingRepository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingPreview" ADD CONSTRAINT "CodingPreview_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "MemberAgentConversationCodingCommand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
