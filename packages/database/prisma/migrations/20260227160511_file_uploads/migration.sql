-- CreateEnum
CREATE TYPE "UploadLocation" AS ENUM ('Post', 'Comment', 'Message');

-- CreateEnum
CREATE TYPE "FileUploadStatus" AS ENUM ('Pending', 'Cancelled', 'MarkedForDeletion', 'Deleted', 'Uploaded', 'Pruned', 'Failed');

-- CreateTable
CREATE TABLE "fileUploads" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "memberId" TEXT NOT NULL,
    "uploadLocation" "UploadLocation",
    "locationId" TEXT,
    "bucket" TEXT NOT NULL,
    "objectUrl" TEXT NOT NULL,
    "status" "FileUploadStatus" NOT NULL DEFAULT 'Pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fileUploads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fileUploads_id_idx" ON "fileUploads"("id");

-- CreateIndex
CREATE INDEX "fileUploads_memberId_idx" ON "fileUploads"("memberId");

-- CreateIndex
CREATE INDEX "fileUploads_status_idx" ON "fileUploads"("status");

-- CreateIndex
CREATE INDEX "fileUploads_uploadLocation_locationId_idx" ON "fileUploads"("uploadLocation", "locationId");

-- AddForeignKey
ALTER TABLE "fileUploads" ADD CONSTRAINT "fileUploads_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
