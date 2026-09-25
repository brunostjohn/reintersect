-- AlterTable
ALTER TABLE "CustomEmoji" ADD COLUMN     "caption" TEXT,
ADD COLUMN     "captionedAt" TIMESTAMP(3),
ADD COLUMN     "meaning" TEXT;
