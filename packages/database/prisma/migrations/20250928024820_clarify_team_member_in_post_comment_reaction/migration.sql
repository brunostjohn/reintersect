/*
  Warnings:

  - You are about to drop the column `createdByMemberId` on the `TeamMessageBoardPostCommentReaction` table. All the data in the column will be lost.
  - Added the required column `createdByTeamMemberId` to the `TeamMessageBoardPostCommentReaction` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "public"."TeamMessageBoardPostCommentReaction" DROP CONSTRAINT "TeamMessageBoardPostCommentReaction_createdByMemberId_fkey";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostCommentReaction_createdByMemberId_comme_idx";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostCommentReaction_createdByMemberId_idx";

-- AlterTable
ALTER TABLE "public"."TeamMessageBoardPostCommentReaction" RENAME COLUMN "createdByMemberId" TO "createdByTeamMemberId";

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_createdByTeamMemberId_idx" ON "public"."TeamMessageBoardPostCommentReaction"("createdByTeamMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostCommentReaction_createdByTeamMemberId_c_idx" ON "public"."TeamMessageBoardPostCommentReaction"("createdByTeamMemberId", "commentId");

-- AddForeignKey
ALTER TABLE "public"."TeamMessageBoardPostCommentReaction" ADD CONSTRAINT "TeamMessageBoardPostCommentReaction_createdByTeamMemberId_fkey" FOREIGN KEY ("createdByTeamMemberId") REFERENCES "public"."TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
