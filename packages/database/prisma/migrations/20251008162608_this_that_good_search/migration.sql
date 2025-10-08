-- CreateTable
CREATE TABLE "public"."SearchQuery" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "selectedPostId" TEXT,
    "selectedCircleId" TEXT,
    "selectedMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchQuery_id_idx" ON "public"."SearchQuery"("id");

-- CreateIndex
CREATE INDEX "SearchQuery_query_idx" ON "public"."SearchQuery"("query");

-- CreateIndex
CREATE INDEX "SearchQuery_createdAt_idx" ON "public"."SearchQuery"("createdAt");

-- CreateIndex
CREATE INDEX "SearchQuery_updatedAt_idx" ON "public"."SearchQuery"("updatedAt");

-- CreateIndex
CREATE INDEX "SearchQuery_query_createdAt_idx" ON "public"."SearchQuery"("query", "createdAt");

-- CreateIndex
CREATE INDEX "SearchQuery_query_updatedAt_idx" ON "public"."SearchQuery"("query", "updatedAt");

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "public"."member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedPostId_fkey" FOREIGN KEY ("selectedPostId") REFERENCES "public"."TeamMessageBoardPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedCircleId_fkey" FOREIGN KEY ("selectedCircleId") REFERENCES "public"."Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedMemberId_fkey" FOREIGN KEY ("selectedMemberId") REFERENCES "public"."member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
