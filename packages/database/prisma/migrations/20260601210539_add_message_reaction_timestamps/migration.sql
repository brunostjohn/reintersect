-- AlterTable
ALTER TABLE "MemberChatMessageReaction" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Keep existing rows valid while matching the Prisma schema's @updatedAt field,
-- which has no database-level default for future inserts.
ALTER TABLE "MemberChatMessageReaction" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "MemberChatMessageReaction_messageId_createdAt_idx" ON "MemberChatMessageReaction"("messageId", "createdAt" ASC);
