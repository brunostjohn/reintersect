-- AlterTable
ALTER TABLE "MemberAgentConversation" ADD COLUMN     "generationRequestedById" TEXT,
ADD COLUMN     "hasMultipleParticipants" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastRespondedById" TEXT;

-- CreateTable
CREATE TABLE "MemberAgentConversationParticipant" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "lastParticipatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MemberAgentConversationParticipant_memberId_lastParticipate_idx" ON "MemberAgentConversationParticipant"("memberId", "lastParticipatedAt");

-- CreateIndex
CREATE INDEX "MemberAgentConversationParticipant_conversationId_idx" ON "MemberAgentConversationParticipant"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberAgentConversationParticipant_memberId_conversationId_key" ON "MemberAgentConversationParticipant"("memberId", "conversationId");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_generationRequestedById_idx" ON "MemberAgentConversation"("generationRequestedById");

-- CreateIndex
CREATE INDEX "MemberAgentConversation_lastRespondedById_idx" ON "MemberAgentConversation"("lastRespondedById");

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_generationRequestedById_fkey" FOREIGN KEY ("generationRequestedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversation" ADD CONSTRAINT "MemberAgentConversation_lastRespondedById_fkey" FOREIGN KEY ("lastRespondedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationParticipant" ADD CONSTRAINT "MemberAgentConversationParticipant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationParticipant" ADD CONSTRAINT "MemberAgentConversationParticipant_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill
INSERT INTO "MemberAgentConversationParticipant"
  ("id", "memberId", "conversationId", "lastParticipatedAt", "createdAt", "updatedAt")
SELECT concat('bkfl', substr(md5(c."id" || ':' || c."memberId"), 1, 20)),
       c."memberId", c."id", c."lastMessageAt", now(), now()
FROM "MemberAgentConversation" c
ON CONFLICT ("memberId", "conversationId") DO NOTHING;
