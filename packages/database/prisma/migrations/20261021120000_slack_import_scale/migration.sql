-- AlterEnum
ALTER TYPE "SlackImportStage" ADD VALUE 'circles';

-- AlterEnum
ALTER TYPE "SlackImportChannelSkipReason" ADD VALUE 'inactive';

-- AlterTable
ALTER TABLE "SlackImport" ADD COLUMN     "activitySweepPages" INTEGER,
ADD COLUMN     "activitySweptAt" TIMESTAMP(3),
ADD COLUMN     "circlesConfirmedByMemberId" TEXT,
ADD COLUMN     "circlesStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle',
ADD COLUMN     "extrasCursor" TEXT,
ADD COLUMN     "followUpsScheduledAt" TIMESTAMP(3),
ADD COLUMN     "probeStatus" "SlackImportTrackStatus" NOT NULL DEFAULT 'idle';

-- AlterTable
ALTER TABLE "SlackImportPrivate" ADD COLUMN     "archiveIndexAfterCreatedAt" TIMESTAMP(3),
ADD COLUMN     "archiveIndexAfterId" TEXT,
ADD COLUMN     "archiveIndexCompletedAt" TIMESTAMP(3),
ADD COLUMN     "archiveIndexProgressAt" TIMESTAMP(3),
ADD COLUMN     "proposalDraft" JSONB,
ADD COLUMN     "proposalDraftRequest" INTEGER;

-- AlterTable
ALTER TABLE "SlackImportGroup" ADD COLUMN     "createSlug" TEXT,
ADD COLUMN     "createVisibility" "TeamVisibility";

-- AlterTable
ALTER TABLE "SlackImportChannel" ADD COLUMN     "activityCoveredSince" TIMESTAMP(3),
ADD COLUMN     "activityProbeQueuedAt" TIMESTAMP(3),
ADD COLUMN     "activityProbedAt" TIMESTAMP(3),
ADD COLUMN     "botMessageCount" INTEGER,
ADD COLUMN     "botNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "humanAuthorCount" INTEGER,
ADD COLUMN     "membersUnknown" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "needsReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recentMessageCount" INTEGER,
ADD COLUMN     "sampledMessageCount" INTEGER;

-- AlterTable
ALTER TABLE "SlackImportExportPart" ADD COLUMN     "channelCursor" TEXT;

-- AddForeignKey
ALTER TABLE "SlackImport" ADD CONSTRAINT "SlackImport_circlesConfirmedByMemberId_fkey" FOREIGN KEY ("circlesConfirmedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

