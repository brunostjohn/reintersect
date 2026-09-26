-- CreateEnum
CREATE TYPE "ReferenceOccurrenceSource" AS ENUM ('post', 'reply', 'agent_message', 'bookmark');

-- CreateEnum
CREATE TYPE "ReferenceForm" AS ENUM ('link', 'chip', 'block', 'cite', 'search_source', 'bookmark');

-- CreateTable
CREATE TABLE "ReferenceOccurrence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "provider" "ConnectorResourceProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "sourceKind" "ReferenceOccurrenceSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "postId" TEXT,
    "replyId" TEXT,
    "agentConversationId" TEXT,
    "teamBookmarkId" TEXT,
    "authorMemberId" TEXT,
    "form" "ReferenceForm" NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceOccurrence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_organizationId_externalRef_idx" ON "ReferenceOccurrence"("organizationId", "externalRef");

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_postId_idx" ON "ReferenceOccurrence"("postId");

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_agentConversationId_idx" ON "ReferenceOccurrence"("agentConversationId");

-- CreateIndex
CREATE INDEX "ReferenceOccurrence_teamBookmarkId_idx" ON "ReferenceOccurrence"("teamBookmarkId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceOccurrence_sourceKind_sourceId_externalRef_key" ON "ReferenceOccurrence"("sourceKind", "sourceId", "externalRef");

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_organizationId_externalRef_fkey" FOREIGN KEY ("organizationId", "externalRef") REFERENCES "ConnectorResource"("organizationId", "externalRef") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_replyId_fkey" FOREIGN KEY ("replyId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_agentConversationId_fkey" FOREIGN KEY ("agentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_teamBookmarkId_fkey" FOREIGN KEY ("teamBookmarkId") REFERENCES "TeamBookmark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceOccurrence" ADD CONSTRAINT "ReferenceOccurrence_authorMemberId_fkey" FOREIGN KEY ("authorMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
