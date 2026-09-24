-- CreateEnum
CREATE TYPE "FileTransformStatus" AS ENUM ('Pending', 'Completed', 'Skipped', 'Failed');

-- AlterTable
ALTER TABLE "fileUploads" ADD COLUMN     "blurhash" TEXT,
ADD COLUMN     "height" INTEGER,
ADD COLUMN     "imageAnimated" BOOLEAN,
ADD COLUMN     "transformRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "transformStatus" "FileTransformStatus",
ADD COLUMN     "transformedAt" TIMESTAMP(3),
ADD COLUMN     "width" INTEGER;

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "imageTransformedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "imageTransformedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "imageTransformedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "fileUploads_status_transformRevision_createdAt_idx" ON "fileUploads"("status", "transformRevision", "createdAt");
