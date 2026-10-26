-- CreateTable
CREATE TABLE "ConnectChatUserGroup" (
    "id" TEXT NOT NULL,
    "peerId" TEXT NOT NULL,
    "externalGroupId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectChatUserGroup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ConnectChatUserGroup_peerId_handle_idx" ON "ConnectChatUserGroup"("peerId", "handle");

-- CreateIndex
CREATE INDEX "ConnectChatUserGroup_actorId_idx" ON "ConnectChatUserGroup"("actorId");

-- CreateIndex
CREATE UNIQUE INDEX "ConnectChatUserGroup_peerId_externalGroupId_key" ON "ConnectChatUserGroup"("peerId", "externalGroupId");

-- AddForeignKey
ALTER TABLE "ConnectChatUserGroup" ADD CONSTRAINT "ConnectChatUserGroup_peerId_fkey" FOREIGN KEY ("peerId") REFERENCES "TeamConnectionPeer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConnectChatUserGroup" ADD CONSTRAINT "ConnectChatUserGroup_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Actor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- UpdateData
UPDATE "ConnectChannelMember" AS member
SET "state" = 'left', "leftAt" = now() AT TIME ZONE 'UTC', "updatedAt" = now() AT TIME ZONE 'UTC'
FROM "TeamConnectionPeer" AS peer
JOIN "ConnectChatInstallation" AS installation ON installation."id" = peer."chatInstallationId"
WHERE member."peerId" = peer."id"
  AND member."externalUserId" = installation."botUserId"
  AND member."state" = 'present'
  AND peer."rosterFrozenAt" IS NULL;
