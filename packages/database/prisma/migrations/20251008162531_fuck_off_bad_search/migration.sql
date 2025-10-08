/*
  Warnings:

  - You are about to drop the `SearchQuery` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "public"."SearchQuery" DROP CONSTRAINT "SearchQuery_memberId_fkey";

-- DropTable
DROP TABLE "public"."SearchQuery";
