-- AlterEnum
ALTER TYPE "PublicLinkKind" ADD VALUE 'chatMessage';
ALTER TYPE "PublicLinkKind" ADD VALUE 'chatConversation';

-- CreateEnum
CREATE TYPE "PublicLinkShape" AS ENUM ('whole', 'outcome');

-- AlterTable
ALTER TABLE "PublicLink" ADD COLUMN     "messageId" TEXT,
ADD COLUMN     "shape" "PublicLinkShape" NOT NULL DEFAULT 'whole';

-- AlterTable
ALTER TABLE "PublicLink" ALTER COLUMN "shape" SET DEFAULT 'outcome';

-- CreateIndex
CREATE UNIQUE INDEX "PublicLink_messageId_key" ON "PublicLink"("messageId");

-- AddForeignKey
ALTER TABLE "PublicLink" ADD CONSTRAINT "PublicLink_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
