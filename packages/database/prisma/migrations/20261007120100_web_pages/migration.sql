-- CreateEnum
CREATE TYPE "WebPageStatus" AS ENUM ('Pending', 'Ready', 'Failed');

-- CreateEnum
CREATE TYPE "WebPageFailure" AS ENUM ('invalid', 'blocked', 'timeout', 'unreachable', 'upstream_status', 'not_found', 'too_large', 'unsupported');

-- CreateEnum
CREATE TYPE "WebPageContentSource" AS ENUM ('firecrawl', 'readability', 'pdf');

-- CreateTable
CREATE TABLE "WebFavicon" (
    "id" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "iconKey" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "transformedAt" TIMESTAMP(3),
    "failure" "WebPageFailure",
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "fetchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebFavicon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebPage" (
    "id" TEXT NOT NULL,
    "normalizedUrl" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "finalUrl" TEXT,
    "canonicalUrl" TEXT,
    "status" "WebPageStatus" NOT NULL DEFAULT 'Pending',
    "failure" "WebPageFailure",
    "upstreamStatus" INTEGER,
    "title" TEXT,
    "description" TEXT,
    "siteName" TEXT,
    "ogType" TEXT,
    "publishedAt" TIMESTAMP(3),
    "modifiedAt" TIMESTAMP(3),
    "author" TEXT,
    "lang" TEXT,
    "contentType" TEXT,
    "seedTitle" TEXT,
    "seedPublishedAt" TIMESTAMP(3),
    "imageSourceUrl" TEXT,
    "imageKey" TEXT,
    "imageWidth" INTEGER,
    "imageHeight" INTEGER,
    "imageTransformedAt" TIMESTAMP(3),
    "faviconId" TEXT,
    "contentHash" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "fetchedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebPageContent" (
    "webPageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "source" "WebPageContentSource" NOT NULL,
    "truncated" BOOLEAN NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPageContent_pkey" PRIMARY KEY ("webPageId")
);

-- AlterTable
ALTER TABLE "ConnectorResource" ADD COLUMN "webPageId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "WebFavicon_host_key" ON "WebFavicon"("host");

-- CreateIndex
CREATE UNIQUE INDEX "WebPage_normalizedUrl_key" ON "WebPage"("normalizedUrl");

-- CreateIndex
CREATE INDEX "WebPage_status_fetchedAt_idx" ON "WebPage"("status", "fetchedAt");

-- CreateIndex
CREATE INDEX "ConnectorResource_webPageId_idx" ON "ConnectorResource"("webPageId");

-- AddForeignKey
ALTER TABLE "WebPage" ADD CONSTRAINT "WebPage_faviconId_fkey" FOREIGN KEY ("faviconId") REFERENCES "WebFavicon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebPageContent" ADD CONSTRAINT "WebPageContent_webPageId_fkey" FOREIGN KEY ("webPageId") REFERENCES "WebPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectorResource" ADD CONSTRAINT "ConnectorResource_webPageId_fkey" FOREIGN KEY ("webPageId") REFERENCES "WebPage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
