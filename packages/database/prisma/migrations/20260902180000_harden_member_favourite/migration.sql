-- DeleteData
DELETE FROM "MemberFavourite";

-- DropForeignKey
ALTER TABLE "MemberFavourite" DROP CONSTRAINT "MemberFavourite_memberAgentConversationId_fkey";

-- DropForeignKey
ALTER TABLE "MemberFavourite" DROP CONSTRAINT "MemberFavourite_ownerId_fkey";

-- DropForeignKey
ALTER TABLE "MemberFavourite" DROP CONSTRAINT "MemberFavourite_personId_fkey";

-- DropForeignKey
ALTER TABLE "MemberFavourite" DROP CONSTRAINT "MemberFavourite_teamId_fkey";

-- AlterTable
ALTER TABLE "MemberFavourite" ADD COLUMN     "position" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "MemberFavourite_ownerId_position_idx" ON "MemberFavourite"("ownerId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "MemberFavourite_ownerId_personId_key" ON "MemberFavourite"("ownerId", "personId");

-- CreateIndex
CREATE UNIQUE INDEX "MemberFavourite_ownerId_teamId_key" ON "MemberFavourite"("ownerId", "teamId");

-- AddForeignKey
ALTER TABLE "MemberFavourite" ADD CONSTRAINT "MemberFavourite_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberFavourite" ADD CONSTRAINT "MemberFavourite_personId_fkey" FOREIGN KEY ("personId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberFavourite" ADD CONSTRAINT "MemberFavourite_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberFavourite" ADD CONSTRAINT "MemberFavourite_memberAgentConversationId_fkey" FOREIGN KEY ("memberAgentConversationId") REFERENCES "MemberAgentConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
