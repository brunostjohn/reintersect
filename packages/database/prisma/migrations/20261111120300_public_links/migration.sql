-- CreateEnum
CREATE TYPE "PublicLinkKind" AS ENUM ('post', 'decision', 'agentChat');

-- AlterEnum
ALTER TYPE "WorkspaceAccessVia" ADD VALUE 'public_link';

-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "publicLinksEnabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "PublicLink" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" "PublicLinkKind" NOT NULL,
    "token" TEXT NOT NULL,
    "teamId" TEXT,
    "postId" TEXT,
    "decisionId" TEXT,
    "agentConversationId" TEXT,
    "includeReplies" BOOLEAN NOT NULL DEFAULT false,
    "title" TEXT NOT NULL,
    "sourceCountAtSnapshot" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "snapshotAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicLinkSnapshot" (
    "publicLinkId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "media" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicLinkSnapshot_pkey" PRIMARY KEY ("publicLinkId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_token_key" ON "PublicLink"("token");

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_agentConversationId_key" ON "PublicLink"("agentConversationId");

-- CreateIndex
CREATE INDEX "PublicLink_organizationId_createdAt_idx" ON "PublicLink"("organizationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PublicLink_createdById_createdAt_idx" ON "PublicLink"("createdById", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PublicLink_teamId_idx" ON "PublicLink"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_postId_kind_key" ON "PublicLink"("postId", "kind");

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_agentConversationId_fkey" FOREIGN KEY ("agentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicLinkSnapshot" ADD CONSTRAINT "PublicLinkSnapshot_publicLinkId_fkey" FOREIGN KEY ("publicLinkId") REFERENCES "PublicLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

