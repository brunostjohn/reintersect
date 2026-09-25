-- CreateTable
CREATE TABLE "CustomEmoji" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "teamId" TEXT,
    "addedByMemberId" TEXT,
    "name" TEXT NOT NULL,
    "activeName" TEXT,
    "image" TEXT NOT NULL,
    "imageTransformedAt" TIMESTAMP(3),
    "imageAnimated" BOOLEAN,
    "colourMap" JSONB,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomEmoji_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CustomEmoji_organizationId_deletedAt_createdAt_idx" ON "CustomEmoji"("organizationId", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "CustomEmoji_teamId_deletedAt_idx" ON "CustomEmoji"("teamId", "deletedAt");

-- CreateIndex
CREATE INDEX "CustomEmoji_imageTransformedAt_createdAt_idx" ON "CustomEmoji"("imageTransformedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomEmoji_organizationId_activeName_key" ON "CustomEmoji"("organizationId", "activeName");

-- AddForeignKey
ALTER TABLE "CustomEmoji" ADD CONSTRAINT "CustomEmoji_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomEmoji" ADD CONSTRAINT "CustomEmoji_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomEmoji" ADD CONSTRAINT "CustomEmoji_addedByMemberId_fkey" FOREIGN KEY ("addedByMemberId") REFERENCES "member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
