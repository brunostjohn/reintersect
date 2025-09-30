/*
  Warnings:

  - You are about to drop the column `createdByMemberId` on the `TeamMessageBoardPostReaction` table. All the data in the column will be lost.
  - Added the required column `createdByTeamMemberId` to the `TeamMessageBoardPostReaction` table without a default value. This is not possible if the table is not empty.

*/
DELETE FROM "public"."TeamMessageBoardPostReaction";

-- DropForeignKey
ALTER TABLE "public"."TeamMessageBoardPostReaction" DROP CONSTRAINT "TeamMessageBoardPostReaction_createdByMemberId_fkey";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostReaction_createdByMemberId_idx";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostReaction_createdByMemberId_postId_idx";

-- AlterTable
ALTER TABLE "public"."TeamMessageBoardPostReaction" DROP COLUMN "createdByMemberId",
ADD COLUMN     "createdByTeamMemberId" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_createdByTeamMemberId_idx" ON "public"."TeamMessageBoardPostReaction"("createdByTeamMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostReaction_createdByTeamMemberId_postId_idx" ON "public"."TeamMessageBoardPostReaction"("createdByTeamMemberId", "postId");

-- AddForeignKey
ALTER TABLE "public"."TeamMessageBoardPostReaction" ADD CONSTRAINT "TeamMessageBoardPostReaction_createdByTeamMemberId_fkey" FOREIGN KEY ("createdByTeamMemberId") REFERENCES "public"."TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
