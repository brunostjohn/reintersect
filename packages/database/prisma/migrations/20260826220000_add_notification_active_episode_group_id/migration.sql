ALTER TABLE "Notification" ADD COLUMN "activeEpisodeGroupId" TEXT;

CREATE UNIQUE INDEX "Notification_memberId_notificationType_activeEpisodeGroupId_key"
ON "Notification"("memberId", "notificationType", "activeEpisodeGroupId");
