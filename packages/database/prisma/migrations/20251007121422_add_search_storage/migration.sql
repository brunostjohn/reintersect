-- CreateTable
CREATE TABLE "public"."SearchQuery" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "query" TEXT NOT NULL,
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
