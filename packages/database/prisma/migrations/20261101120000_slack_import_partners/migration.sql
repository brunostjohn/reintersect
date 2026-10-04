-- AlterEnum
ALTER TYPE "SlackImportWizardStep" ADD VALUE 'partners' BEFORE 'people';

-- AlterTable
ALTER TABLE "SlackImportChannel" ADD COLUMN     "connectInvitePostedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SlackImportSharedTeam" (
    "importId" TEXT NOT NULL,
    "slackTeamId" TEXT NOT NULL,
    "name" TEXT,
    "iconUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SlackImportSharedTeam_pkey" PRIMARY KEY ("importId","slackTeamId")
);

-- AddForeignKey
ALTER TABLE "SlackImportSharedTeam" ADD CONSTRAINT "SlackImportSharedTeam_importId_fkey" FOREIGN KEY ("importId") REFERENCES "SlackImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
