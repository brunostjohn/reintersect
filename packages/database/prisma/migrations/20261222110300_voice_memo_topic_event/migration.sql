-- AlterTable
ALTER TABLE "TeamMessageBoardPostEvent" ADD COLUMN     "voiceMemoId" TEXT,
ADD COLUMN     "voiceMemoTopicIndex" INTEGER;

-- AddForeignKey
ALTER TABLE "TeamMessageBoardPostEvent" ADD CONSTRAINT "TeamMessageBoardPostEvent_voiceMemoId_fkey" FOREIGN KEY ("voiceMemoId") REFERENCES "VoiceMemo"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
