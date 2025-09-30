/*
  Warnings:

  - You are about to drop the column `memberId` on the `TeamMessageBoardPostSubscriber` table. All the data in the column will be lost.
  - Added the required column `teamMemberId` to the `TeamMessageBoardPostSubscriber` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "public"."TeamMessageBoardPostSubscriber" DROP CONSTRAINT "TeamMessageBoardPostSubscriber_memberId_fkey";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostSubscriber_memberId_idx";

-- DropIndex
DROP INDEX "public"."TeamMessageBoardPostSubscriber_postId_memberId_idx";

-- AlterTable
ALTER TABLE "public"."TeamMessageBoardPostSubscriber" RENAME COLUMN "memberId" TO "teamMemberId";

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_teamMemberId_idx" ON "public"."TeamMessageBoardPostSubscriber"("teamMemberId");

-- CreateIndex
CREATE INDEX "TeamMessageBoardPostSubscriber_postId_teamMemberId_idx" ON "public"."TeamMessageBoardPostSubscriber"("postId", "teamMemberId");

-- AddForeignKey
ALTER TABLE "public"."TeamMessageBoardPostSubscriber" ADD CONSTRAINT "TeamMessageBoardPostSubscriber_teamMemberId_fkey" FOREIGN KEY ("teamMemberId") REFERENCES "public"."TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
