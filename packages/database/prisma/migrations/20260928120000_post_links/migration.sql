-- CreateEnum
CREATE TYPE "PostLinkKind" AS ENUM ('mention', 'memory', 'similar');

-- CreateEnum
CREATE TYPE "PostLinkSource" AS ENUM ('post', 'reply');

-- CreateTable
CREATE TABLE "PostLink" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "fromPostId" TEXT NOT NULL,
    "toPostId" TEXT NOT NULL,
    "kind" "PostLinkKind" NOT NULL,
    "source" "PostLinkSource",
    "score" DOUBLE PRECISION,
    "reason" TEXT,
    "dismissedAt" TIMESTAMP(3),
    "dismissedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostLink_toPostId_idx" ON "PostLink"("toPostId");

-- CreateIndex
CREATE INDEX "PostLink_organizationId_idx" ON "PostLink"("organizationId");

-- CreateIndex
CREATE INDEX "PostLink_dismissedById_idx" ON "PostLink"("dismissedById");

-- CreateIndex
CREATE UNIQUE INDEX "PostLink_fromPostId_toPostId_kind_key" ON "PostLink"("fromPostId", "toPostId", "kind");

-- AddForeignKey
ALTER TABLE "PostLink" ADD CONSTRAINT "PostLink_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLink" ADD CONSTRAINT "PostLink_fromPostId_fkey" FOREIGN KEY ("fromPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLink" ADD CONSTRAINT "PostLink_toPostId_fkey" FOREIGN KEY ("toPostId") REFERENCES "TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostLink" ADD CONSTRAINT "PostLink_dismissedById_fkey" FOREIGN KEY ("dismissedById") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
