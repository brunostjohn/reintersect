-- DropForeignKey
ALTER TABLE "PostReplyHint" DROP CONSTRAINT "PostReplyHint_postId_fkey";

-- AlterTable
ALTER TABLE "PostReplyHint" ALTER COLUMN "postId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "PostReplyHint" ADD CONSTRAINT "PostReplyHint_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;
