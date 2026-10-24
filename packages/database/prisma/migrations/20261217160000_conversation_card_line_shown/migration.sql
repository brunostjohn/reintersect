-- AlterTable
ALTER TABLE "ConversationCard" ADD COLUMN "lineShown" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "ConversationCard" ALTER COLUMN "lineShown" SET DEFAULT false;
