-- AlterEnum
ALTER TYPE "SlackImportChannelDecision" ADD VALUE 'fold';

-- CreateEnum
CREATE TYPE "SlackImportFoldSkipReason" AS ENUM ('overCap', 'noMessages', 'stillLive');

-- AlterTable
ALTER TABLE "SlackImport" ADD COLUMN "channelsFolded" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "SlackImportChannel" ADD COLUMN "foldSkipReason" "SlackImportFoldSkipReason",
ADD COLUMN "foldedPostId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "SlackImportChannel_foldedPostId_key" ON "SlackImportChannel"("foldedPostId");

-- AddForeignKey
ALTER TABLE "SlackImportChannel" ADD CONSTRAINT "SlackImportChannel_foldedPostId_fkey" FOREIGN KEY ("foldedPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;
