-- AlterTable
ALTER TABLE "MemberChatMessage" ADD COLUMN     "uploadStaged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "stagedUploads" JSONB;

-- AlterTable
ALTER TABLE "TeamMessageBoardPostComment" ADD COLUMN     "uploadStaged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "stagedUploads" JSONB;
