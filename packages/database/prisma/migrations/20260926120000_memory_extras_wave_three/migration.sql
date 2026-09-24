-- CreateEnum
CREATE TYPE "PostResourceBoundBy" AS ENUM ('post', 'tool', 'write_back', 'related', 'dismissed');

-- CreateEnum
CREATE TYPE "PostReplyHintStatus" AS ENUM ('answered', 'none', 'failed');

-- CreateEnum
CREATE TYPE "ConnectorImportStatus" AS ENUM ('pending', 'running', 'done', 'failed', 'skipped_unpaid');

-- CreateTable
CREATE TABLE "WorkspaceIntegrationWorkspaceLink" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalId" TEXT NOT NULL,
    "externalName" TEXT,
    "commentBack" BOOLEAN NOT NULL DEFAULT true,
    "historyDays" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceIntegrationWorkspaceLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectorResource" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "state" TEXT,
    "authorLogin" TEXT,
    "authorName" TEXT,
    "authorAvatarUrl" TEXT,
    "externalCreatedAt" TIMESTAMP(3),
    "externalUpdatedAt" TIMESTAMP(3),
    "details" JSONB NOT NULL,
    "syncedAt" TIMESTAMP(3),
    "resolveAttemptedAt" TIMESTAMP(3),
    "resolveAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectorResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostResource" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "boundBy" "PostResourceBoundBy" NOT NULL,
    "score" DOUBLE PRECISION,
    "reason" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectorWriteBack" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "commentUrl" TEXT,
    "contentHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectorWriteBack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostReplyHint" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "replyId" TEXT NOT NULL,
    "status" "PostReplyHintStatus" NOT NULL,
    "answer" TEXT,
    "citations" JSONB NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostReplyHint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConnectorImport" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "IntegrationProvider" NOT NULL,
    "externalId" TEXT NOT NULL,
    "teamId" TEXT,
    "sinceAt" TIMESTAMP(3) NOT NULL,
    "status" "ConnectorImportStatus" NOT NULL DEFAULT 'pending',
    "imported" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER,
    "runId" TEXT NOT NULL,
    "cursor" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectorImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkspaceIntegrationWorkspaceLink_organizationId_provider_e_key" ON "WorkspaceIntegrationWorkspaceLink"("organizationId", "provider", "externalId");

-- CreateIndex
CREATE INDEX "ConnectorResource_syncedAt_resolveAttemptedAt_idx" ON "ConnectorResource"("syncedAt", "resolveAttemptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectorResource_organizationId_externalRef_key" ON "ConnectorResource"("organizationId", "externalRef");

-- CreateIndex
CREATE INDEX "PostResource_organizationId_externalRef_idx" ON "PostResource"("organizationId", "externalRef");

-- CreateIndex
CREATE INDEX "PostResource_dismissedById_idx" ON "PostResource"("dismissedById");

-- CreateIndex
CREATE UNIQUE INDEX "PostResource_postId_externalRef_key" ON "PostResource"("postId", "externalRef");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectorWriteBack_organizationId_provider_externalRef_key" ON "ConnectorWriteBack"("organizationId", "provider", "externalRef");

-- CreateIndex
CREATE UNIQUE INDEX "PostReplyHint_replyId_key" ON "PostReplyHint"("replyId");

-- CreateIndex
CREATE INDEX "PostReplyHint_postId_idx" ON "PostReplyHint"("postId");

-- CreateIndex
CREATE INDEX "ConnectorImport_organizationId_provider_externalId_createdA_idx" ON "ConnectorImport"("organizationId", "provider", "externalId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ConnectorImport_teamId_createdAt_idx" ON "ConnectorImport"("teamId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "WorkspaceIntegrationWorkspaceLink" ADD CONSTRAINT "WorkspaceIntegrationWorkspaceLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorResource" ADD CONSTRAINT "ConnectorResource_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostResource" ADD CONSTRAINT "PostResource_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostResource" ADD CONSTRAINT "PostResource_organizationId_externalRef_fkey" FOREIGN KEY ("organizationId", "externalRef") REFERENCES "ConnectorResource"("organizationId", "externalRef") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostResource" ADD CONSTRAINT "PostResource_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostResource" ADD CONSTRAINT "PostResource_dismissedById_fkey" FOREIGN KEY ("dismissedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorWriteBack" ADD CONSTRAINT "ConnectorWriteBack_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReplyHint" ADD CONSTRAINT "PostReplyHint_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReplyHint" ADD CONSTRAINT "PostReplyHint_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostReplyHint" ADD CONSTRAINT "PostReplyHint_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorImport" ADD CONSTRAINT "ConnectorImport_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorImport" ADD CONSTRAINT "ConnectorImport_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN "connectorResourceId" TEXT;

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_connectorResourceId_idx" ON "AgentMemoryProvenance"("connectorResourceId");

-- AddForeignKey
ALTER TABLE "AgentMemoryProvenance" ADD CONSTRAINT "AgentMemoryProvenance_connectorResourceId_fkey" FOREIGN KEY ("connectorResourceId") REFERENCES "ConnectorResource"("id") ON DELETE SET NULL ON UPDATE CASCADE;
