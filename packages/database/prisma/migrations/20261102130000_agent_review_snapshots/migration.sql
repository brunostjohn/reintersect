-- CreateEnum
CREATE TYPE "AgentCodingReviewFileStatus" AS ENUM ('added', 'deleted', 'modified', 'renamed');

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingReviewSnapshot" (
    "id" TEXT NOT NULL,
    "repositoryId" TEXT NOT NULL,
    "head" TEXT NOT NULL,
    "base" TEXT NOT NULL,
    "commits" JSONB NOT NULL,
    "truncated" BOOLEAN NOT NULL,
    "revision" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MemberAgentConversationCodingReviewSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemberAgentConversationCodingReviewSnapshotFile" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "previousPath" TEXT,
    "status" "AgentCodingReviewFileStatus" NOT NULL,
    "binary" BOOLEAN NOT NULL,
    "additions" INTEGER NOT NULL,
    "deletions" INTEGER NOT NULL,
    "lines" INTEGER NOT NULL,
    "bytes" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "patch" TEXT,

    CONSTRAINT "MemberAgentConversationCodingReviewSnapshotFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CodingReviewSnapshot_repositoryId_key" ON "MemberAgentConversationCodingReviewSnapshot"("repositoryId");

-- CreateIndex
CREATE UNIQUE INDEX "CodingReviewSnapshotFile_snapshotId_path_key" ON "MemberAgentConversationCodingReviewSnapshotFile"("snapshotId", "path");

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingReviewSnapshot" ADD CONSTRAINT "CodingReviewSnapshot_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "MemberAgentConversationCodingRepository"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemberAgentConversationCodingReviewSnapshotFile" ADD CONSTRAINT "CodingReviewSnapshotFile_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "MemberAgentConversationCodingReviewSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
