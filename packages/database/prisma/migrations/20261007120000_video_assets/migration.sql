-- CreateEnum
CREATE TYPE "VideoAssetStatus" AS ENUM ('Uploading', 'Preparing', 'Ready', 'Errored');

-- CreateEnum
CREATE TYPE "VideoTranscriptStatus" AS ENUM ('None', 'Pending', 'Ready', 'Failed');

-- CreateEnum
CREATE TYPE "VideoStaticRenditionStatus" AS ENUM ('Pending', 'Ready', 'Skipped', 'Errored');

-- CreateTable
CREATE TABLE "VideoAsset" (
    "fileUploadId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "muxUploadId" TEXT,
    "muxAssetId" TEXT,
    "playbackId" TEXT,
    "status" "VideoAssetStatus" NOT NULL DEFAULT 'Uploading',
    "errorMessage" TEXT,
    "durationMs" INTEGER,
    "aspectRatio" TEXT,
    "resolutionTier" TEXT,
    "transcriptStatus" "VideoTranscriptStatus" NOT NULL DEFAULT 'Pending',
    "transcriptTrackId" TEXT,
    "staticRenditionStatus" "VideoStaticRenditionStatus" NOT NULL DEFAULT 'Pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoAsset_pkey" PRIMARY KEY ("fileUploadId")
);

-- CreateTable
CREATE TABLE "VideoAssetTranscriptCue" (
    "id" TEXT NOT NULL,
    "fileUploadId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "VideoAssetTranscriptCue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VideoMomentReaction" (
    "id" TEXT NOT NULL,
    "fileUploadId" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "timeMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoMomentReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VideoAsset_muxUploadId_key" ON "VideoAsset"("muxUploadId");

-- CreateIndex
CREATE UNIQUE INDEX "VideoAsset_muxAssetId_key" ON "VideoAsset"("muxAssetId");

-- CreateIndex
CREATE INDEX "VideoAsset_orgId_idx" ON "VideoAsset"("orgId");

-- CreateIndex
CREATE INDEX "VideoAsset_status_updatedAt_idx" ON "VideoAsset"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "VideoAsset_transcriptStatus_updatedAt_idx" ON "VideoAsset"("transcriptStatus", "updatedAt");

-- CreateIndex
CREATE INDEX "VideoAssetTranscriptCue_fileUploadId_startMs_idx" ON "VideoAssetTranscriptCue"("fileUploadId", "startMs");

-- CreateIndex
CREATE UNIQUE INDEX "VideoAssetTranscriptCue_fileUploadId_seq_key" ON "VideoAssetTranscriptCue"("fileUploadId", "seq");

-- CreateIndex
CREATE INDEX "VideoMomentReaction_fileUploadId_idx" ON "VideoMomentReaction"("fileUploadId");

-- CreateIndex
CREATE INDEX "VideoMomentReaction_orgId_idx" ON "VideoMomentReaction"("orgId");

-- CreateIndex
CREATE INDEX "VideoMomentReaction_memberId_idx" ON "VideoMomentReaction"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "VideoMomentReaction_fileUploadId_memberId_emoji_timeMs_key" ON "VideoMomentReaction"("fileUploadId", "memberId", "emoji", "timeMs");

-- AddForeignKey
ALTER TABLE "VideoAsset" ADD CONSTRAINT "VideoAsset_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoAsset" ADD CONSTRAINT "VideoAsset_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoAssetTranscriptCue" ADD CONSTRAINT "VideoAssetTranscriptCue_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "VideoAsset"("fileUploadId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoMomentReaction" ADD CONSTRAINT "VideoMomentReaction_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "VideoAsset"("fileUploadId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoMomentReaction" ADD CONSTRAINT "VideoMomentReaction_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VideoMomentReaction" ADD CONSTRAINT "VideoMomentReaction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
