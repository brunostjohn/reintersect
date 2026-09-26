-- CreateEnum
CREATE TYPE "TeamBookmarkKind" AS ENUM ('link', 'folder');

-- DropForeignKey
ALTER TABLE "TeamPin" DROP CONSTRAINT "TeamPin_teamId_fkey";

-- DropTable
DROP TABLE "TeamPin";

-- CreateTable
CREATE TABLE "CustomEmojiAlias" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customEmojiId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomEmojiAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamBookmark" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "parentId" TEXT,
    "kind" "TeamBookmarkKind" NOT NULL,
    "name" TEXT NOT NULL,
    "href" TEXT,
    "emoji" TEXT,
    "position" TEXT NOT NULL,
    "addedByMemberId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamBookmark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomEmojiAlias_customEmojiId_idx" ON "CustomEmojiAlias"("customEmojiId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomEmojiAlias_organizationId_name_key" ON "CustomEmojiAlias"("organizationId", "name");

-- CreateIndex
CREATE INDEX "TeamBookmark_teamId_parentId_position_idx" ON "TeamBookmark"("teamId", "parentId", "position");

-- CreateIndex
CREATE INDEX "TeamBookmark_parentId_idx" ON "TeamBookmark"("parentId");

-- CreateIndex
CREATE INDEX "TeamBookmark_addedByMemberId_idx" ON "TeamBookmark"("addedByMemberId");

-- AddForeignKey
ALTER TABLE "CustomEmojiAlias" ADD CONSTRAINT "CustomEmojiAlias_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomEmojiAlias" ADD CONSTRAINT "CustomEmojiAlias_customEmojiId_fkey" FOREIGN KEY ("customEmojiId") REFERENCES "CustomEmoji"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBookmark" ADD CONSTRAINT "TeamBookmark_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBookmark" ADD CONSTRAINT "TeamBookmark_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "TeamBookmark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamBookmark" ADD CONSTRAINT "TeamBookmark_addedByMemberId_fkey" FOREIGN KEY ("addedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

