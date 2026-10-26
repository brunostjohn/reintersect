-- CreateEnum
CREATE TYPE "ActivityBulkActionKind" AS ENUM ('markAllRead', 'deleteAllRead');

-- CreateTable
CREATE TABLE "ActivityBulkAction" (
    "id" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" "ActivityBulkActionKind" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "affected" INTEGER NOT NULL,
    "skipped" INTEGER NOT NULL,
    "undo" JSONB NOT NULL DEFAULT '[]',
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityBulkAction_pkey" PRIMARY KEY ("memberId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ActivityBulkAction_id_key" ON "ActivityBulkAction"("id");

-- AddForeignKey
ALTER TABLE "ActivityBulkAction" ADD CONSTRAINT "ActivityBulkAction_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
