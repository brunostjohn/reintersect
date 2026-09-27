-- AlterTable
ALTER TABLE "WebPageContent" ADD COLUMN     "partCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summarizedVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "summaryModel" TEXT,
ADD COLUMN     "summaryShort" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "summaryText" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "webPageContentParts" (
    "id" TEXT NOT NULL,
    "webPageId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "index" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "charCount" INTEGER NOT NULL,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webPageContentParts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "webPageContentParts_webPageId_index_key" ON "webPageContentParts"("webPageId", "index");

-- AddForeignKey
ALTER TABLE "webPageContentParts" ADD CONSTRAINT "webPageContentParts_webPageId_fkey" FOREIGN KEY ("webPageId") REFERENCES "WebPage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
