-- AlterTable
ALTER TABLE "CallParticipant" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "enrollsVoice" BOOLEAN NOT NULL DEFAULT false;
