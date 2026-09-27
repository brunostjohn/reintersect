-- CreateEnum
CREATE TYPE "FileUploadPartKind" AS ENUM ('Page', 'Sheet', 'Slide', 'Section');

-- AlterEnum
ALTER TYPE "AgentMemorySourceKind" ADD VALUE 'fileUpload';

-- AlterTable
ALTER TABLE "AgentMemoryProvenance" ADD COLUMN     "fileUploadId" TEXT;

-- AlterTable
ALTER TABLE "FileUploadDerivative" ADD COLUMN     "partCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summarizedRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summaryModel" TEXT,
ADD COLUMN     "summaryShort" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "summaryText" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "fileUploads" ADD COLUMN     "renderedPageCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "fileUploadParts" (
    "id" TEXT NOT NULL,
    "fileUploadId" TEXT NOT NULL,
    "kind" "FileUploadPartKind" NOT NULL,
    "index" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "charCount" INTEGER NOT NULL,
    "figureHeavy" BOOLEAN NOT NULL DEFAULT false,
    "ocr" BOOLEAN NOT NULL DEFAULT false,
    "meta" JSONB,
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fileUploadParts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentMemoryProvenance_fileUploadId_idx" ON "AgentMemoryProvenance"("fileUploadId");

-- CreateIndex
CREATE INDEX "fileUploadParts_fileUploadId_kind_idx" ON "fileUploadParts"("fileUploadId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "fileUploadParts_fileUploadId_index_key" ON "fileUploadParts"("fileUploadId", "index");

-- AddForeignKey
ALTER TABLE "fileUploadParts" ADD CONSTRAINT "fileUploadParts_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
