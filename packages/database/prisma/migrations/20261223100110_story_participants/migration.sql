-- AlterTable
ALTER TABLE "Story" ADD COLUMN     "participantMemberIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "StoryRevision" ADD COLUMN     "steps" INTEGER,
ADD COLUMN     "toolCalls" INTEGER,
ADD COLUMN     "repaired" BOOLEAN;

-- AlterTable
ALTER TABLE "StoryPhaseChange" ADD COLUMN     "evidence" JSONB;

-- CreateTable
CREATE TABLE "StoryPassCursor" (
    "storyId" TEXT NOT NULL,
    "gateKey" TEXT NOT NULL,
    "throughAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoryPassCursor_pkey" PRIMARY KEY ("storyId","gateKey")
);

-- AddForeignKey
ALTER TABLE "StoryPassCursor" ADD CONSTRAINT "StoryPassCursor_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story"("id") ON DELETE CASCADE ON UPDATE CASCADE;
