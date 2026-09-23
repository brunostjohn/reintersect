-- Server-only derived text and thumbnail data for uploaded files, one row per upload.
CREATE TABLE "FileUploadDerivative" (
    "fileUploadId" TEXT NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "ocrText" TEXT NOT NULL DEFAULT '',
    "extractedText" TEXT NOT NULL DEFAULT '',
    "embeddingText" TEXT NOT NULL DEFAULT '',
    "thumbnailKey" TEXT,
    "derivationRevision" INTEGER NOT NULL DEFAULT 0,
    "derivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FileUploadDerivative_pkey" PRIMARY KEY ("fileUploadId")
);

ALTER TABLE "FileUploadDerivative" ADD CONSTRAINT "FileUploadDerivative_fileUploadId_fkey" FOREIGN KEY ("fileUploadId") REFERENCES "fileUploads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
