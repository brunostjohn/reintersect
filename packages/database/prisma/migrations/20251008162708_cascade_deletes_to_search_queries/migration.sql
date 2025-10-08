-- DropForeignKey
ALTER TABLE "public"."SearchQuery" DROP CONSTRAINT "SearchQuery_memberId_fkey";

-- DropForeignKey
ALTER TABLE "public"."SearchQuery" DROP CONSTRAINT "SearchQuery_selectedCircleId_fkey";

-- DropForeignKey
ALTER TABLE "public"."SearchQuery" DROP CONSTRAINT "SearchQuery_selectedMemberId_fkey";

-- DropForeignKey
ALTER TABLE "public"."SearchQuery" DROP CONSTRAINT "SearchQuery_selectedPostId_fkey";

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "public"."member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedPostId_fkey" FOREIGN KEY ("selectedPostId") REFERENCES "public"."TeamMessageBoardPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedCircleId_fkey" FOREIGN KEY ("selectedCircleId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."SearchQuery" ADD CONSTRAINT "SearchQuery_selectedMemberId_fkey" FOREIGN KEY ("selectedMemberId") REFERENCES "public"."member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
