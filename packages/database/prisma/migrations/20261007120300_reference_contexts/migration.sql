-- CreateEnum
CREATE TYPE "ReferenceContextStatus" AS ENUM ('pending', 'ready', 'skipped', 'failed');

-- CreateEnum
CREATE TYPE "ReferenceContextReason" AS ENUM ('title_says_it', 'thread_too_thin', 'page_unrelated', 'nothing_to_add', 'record_gone', 'no_content', 'post_cap', 'workspace_cap', 'generation', 'timeout', 'invariant_sentences', 'invariant_length', 'invariant_title', 'invariant_banned', 'invariant_empty');

-- CreateTable
CREATE TABLE "ReferenceContext" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "commentId" TEXT,
    "hostKey" TEXT NOT NULL,
    "provider" "ConnectorResourceProvider" NOT NULL,
    "externalRef" TEXT NOT NULL,
    "status" "ReferenceContextStatus" NOT NULL DEFAULT 'pending',
    "reason" "ReferenceContextReason",
    "line" TEXT,
    "quote" TEXT,
    "model" TEXT,
    "promptVersion" TEXT,
    "recordRevision" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "generatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceContext_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferenceContext_organizationId_externalRef_idx" ON "ReferenceContext"("organizationId", "externalRef");

-- CreateIndex
CREATE INDEX "ReferenceContext_organizationId_generatedAt_idx" ON "ReferenceContext"("organizationId", "generatedAt");

-- CreateIndex
CREATE INDEX "ReferenceContext_commentId_idx" ON "ReferenceContext"("commentId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferenceContext_postId_hostKey_externalRef_key" ON "ReferenceContext"("postId", "hostKey", "externalRef");

-- AddForeignKey
ALTER TABLE "ReferenceContext" ADD CONSTRAINT "ReferenceContext_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceContext" ADD CONSTRAINT "ReferenceContext_postId_fkey" FOREIGN KEY ("postId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceContext" ADD CONSTRAINT "ReferenceContext_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TeamMessageBoardPostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferenceContext" ADD CONSTRAINT "ReferenceContext_organizationId_externalRef_fkey" FOREIGN KEY ("organizationId", "externalRef") REFERENCES "ConnectorResource"("organizationId", "externalRef") ON DELETE CASCADE ON UPDATE CASCADE;
