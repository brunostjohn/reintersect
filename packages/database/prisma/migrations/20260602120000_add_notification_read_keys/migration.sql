ALTER TABLE "Notification" ADD COLUMN "readKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "Notification"
SET "readKeys" = CASE
  WHEN "notificationType" = 'added-to-circle' AND "data"->>'circleId' IS NOT NULL THEN ARRAY['team::' || ("data"->>'circleId')]
  WHEN "notificationType" IN ('new-circle-post', 'new-post-reply', 'new-post-subreply') AND "data"->>'postId' IS NOT NULL THEN ARRAY['post::' || ("data"->>'postId')]
  ELSE "readKeys"
END
WHERE "readKeys" = ARRAY[]::TEXT[];

CREATE INDEX "Notification_readKeys_idx" ON "Notification" USING GIN ("readKeys");
