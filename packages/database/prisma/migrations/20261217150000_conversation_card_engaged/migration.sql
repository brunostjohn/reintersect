-- AlterTable
ALTER TABLE "ConversationCard" ADD COLUMN "engaged" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ConversationCard" ALTER COLUMN "engaged" SET DEFAULT false;
