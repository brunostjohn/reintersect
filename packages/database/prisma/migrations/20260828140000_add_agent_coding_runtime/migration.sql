-- CreateEnum
CREATE TYPE "AgentCodingSandboxState" AS ENUM ('Provisioning', 'Running', 'Stopped', 'Expired');

-- CreateEnum
CREATE TYPE "AgentCodingCommandMode" AS ENUM ('Foreground', 'Background');

-- CreateEnum
CREATE TYPE "AgentCodingCommandState" AS ENUM ('Queued', 'Running', 'Completed', 'Failed', 'Cancelled', 'TimedOut', 'OutputLimitExceeded', 'Lost');

-- CreateEnum
CREATE TYPE "AgentCodingCommandContinuationState" AS ENUM ('Disabled', 'AwaitingCompletion', 'Pending', 'Claimed', 'Consumed');

-- CreateEnum
CREATE TYPE "AgentCodingCommandOutputStream" AS ENUM ('Stdout', 'Stderr');

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingSandbox" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "vercelSandboxName" TEXT NOT NULL,
    "state" "AgentCodingSandboxState" NOT NULL DEFAULT 'Provisioning',
    "lifecycleRevision" INTEGER NOT NULL DEFAULT 0,
    "leaseCommittedAt" TIMESTAMP(3),
    "lastTurnAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingSandbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingRepository" (
    "id" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "githubInstallationId" TEXT NOT NULL,
    "githubRepositoryId" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "localPath" TEXT NOT NULL,
    "defaultBranch" TEXT NOT NULL,
    "baseSha" TEXT NOT NULL,
    "branchName" TEXT,
    "publishedHeadSha" TEXT,
    "publishedSourceHeadSha" TEXT,
    "pullRequestNumber" INTEGER,
    "pullRequestUrl" TEXT,
    "pullRequestState" TEXT,
    "configurationOfferedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingRepository_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingConfigurationPullRequest" (
    "id" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "githubRepositoryId" TEXT NOT NULL,
    "branchName" TEXT NOT NULL,
    "baseSha" TEXT NOT NULL,
    "publishedHeadSha" TEXT,
    "pullRequestNumber" INTEGER,
    "pullRequestUrl" TEXT,
    "pullRequestState" TEXT,
    "configurationHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingConfigurationPullRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingCommand" (
    "id" TEXT NOT NULL,
    "sandboxId" TEXT NOT NULL,
    "repositoryId" TEXT,
    "vercelSessionId" TEXT NOT NULL,
    "vercelCommandId" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "cwd" TEXT NOT NULL,
    "mode" "AgentCodingCommandMode" NOT NULL,
    "state" "AgentCodingCommandState" NOT NULL DEFAULT 'Queued',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "exitCode" INTEGER,
    "outputCursor" INTEGER NOT NULL DEFAULT 0,
    "outputBytes" INTEGER NOT NULL DEFAULT 0,
    "outputLines" INTEGER NOT NULL DEFAULT 0,
    "outputEndsWithNewline" BOOLEAN NOT NULL DEFAULT true,
    "firstDiagnostic" TEXT,
    "continuationState" "AgentCodingCommandContinuationState" NOT NULL DEFAULT 'Disabled',
    "continuationClaimId" TEXT,
    "continuationClaimedAt" TIMESTAMP(3),
    "continuationConsumedAt" TIMESTAMP(3),
    "nextWatchAt" TIMESTAMP(3),
    "watchAttempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingCommandOutputChunk" (
    "id" TEXT NOT NULL,
    "commandId" TEXT NOT NULL,
    "cursor" INTEGER NOT NULL,
    "stream" "AgentCodingCommandOutputStream" NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemberAgentConversationCodingCommandOutputChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationCodingSandbox_conversationId_key" ON "MemberAgentConversationCodingSandbox"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationCodingSandbox_vercelSandboxName_key" ON "MemberAgentConversationCodingSandbox"("vercelSandboxName");

-- CreateIndex
CREATE INDEX "MemberAgentConversationCodingSandbox_expiresAt_idx" ON "MemberAgentConversationCodingSandbox"("expiresAt");

-- CreateIndex
CREATE INDEX "MemberAgentConversationCodingSandbox_state_lastTurnAt_idx" ON "MemberAgentConversationCodingSandbox"("state", "lastTurnAt");

-- CreateIndex
CREATE UNIQUE INDEX "CodingRepository_sandboxId_githubRepositoryId_key" ON "MemberAgentConversationCodingRepository"("sandboxId", "githubRepositoryId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationCodingRepository_sandboxId_localPath_key" ON "MemberAgentConversationCodingRepository"("sandboxId", "localPath");

-- CreateIndex
CREATE INDEX "CodingRepository_githubInstallationId_idx" ON "MemberAgentConversationCodingRepository"("githubInstallationId");

-- CreateIndex
CREATE UNIQUE INDEX "CodingConfigPullRequest_sandboxId_githubRepositoryId_key" ON "MemberAgentConversationCodingConfigurationPullRequest"("sandboxId", "githubRepositoryId");

-- CreateIndex
CREATE INDEX "CodingConfigPullRequest_githubRepositoryId_branchName_idx" ON "MemberAgentConversationCodingConfigurationPullRequest"("githubRepositoryId", "branchName");

-- CreateIndex
CREATE UNIQUE INDEX "CodingCommand_sandboxId_vercelSessionId_vercelCommandId_key" ON "MemberAgentConversationCodingCommand"("sandboxId", "vercelSessionId", "vercelCommandId");

-- CreateIndex
CREATE INDEX "MemberAgentConversationCodingCommand_repositoryId_createdAt_idx" ON "MemberAgentConversationCodingCommand"("repositoryId", "createdAt");

-- CreateIndex
CREATE INDEX "MemberAgentConversationCodingCommand_state_nextWatchAt_idx" ON "MemberAgentConversationCodingCommand"("state", "nextWatchAt");

-- CreateIndex
CREATE INDEX "CodingCommand_continuationState_finishedAt_idx" ON "MemberAgentConversationCodingCommand"("continuationState", "finishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CodingCommandOutputChunk_commandId_cursor_key" ON "MemberAgentConversationCodingCommandOutputChunk"("commandId", "cursor");

-- CreateIndex
CREATE INDEX "CodingCommandOutputChunk_commandId_createdAt_idx" ON "MemberAgentConversationCodingCommandOutputChunk"("commandId", "createdAt");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingSandbox" ADD CONSTRAINT "MemberAgentConversationCodingSandbox_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingRepository" ADD CONSTRAINT "MemberAgentConversationCodingRepository_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "MemberAgentConversationCodingSandbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingConfigurationPullRequest" ADD CONSTRAINT "CodingConfigPullRequest_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "MemberAgentConversationCodingSandbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingCommand" ADD CONSTRAINT "MemberAgentConversationCodingCommand_sandboxId_fkey" FOREIGN KEY ("sandboxId") REFERENCES "MemberAgentConversationCodingSandbox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingCommand" ADD CONSTRAINT "MemberAgentConversationCodingCommand_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "MemberAgentConversationCodingRepository"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingCommandOutputChunk" ADD CONSTRAINT "MemberAgentConversationCodingCommandOutputChunk_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "MemberAgentConversationCodingCommand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
