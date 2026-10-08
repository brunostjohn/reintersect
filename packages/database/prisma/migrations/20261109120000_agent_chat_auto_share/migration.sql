-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "agentChatAutoShareTeamId" TEXT;

-- AddForeignKey
ALTER TABLE "organization" ADD CONSTRAINT "organization_agentChatAutoShareTeamId_fkey" FOREIGN KEY ("agentChatAutoShareTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
