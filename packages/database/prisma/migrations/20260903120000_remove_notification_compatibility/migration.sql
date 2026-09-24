UPDATE "TeamMember"
SET "notificationMode" = 'relevant'
WHERE "notificationMode" IS NULL;

UPDATE "TeamMessageBoardPostSubscriber"
SET "notificationPreference" = CASE
  WHEN "receiveNotifications" THEN 'following'::"PostNotificationPreference"
  ELSE 'muted'::"PostNotificationPreference"
END
WHERE "notificationPreference" IS NULL;

INSERT INTO "TeamMessageBoardPostSubscriber" (
  "id", "postId", "teamMemberId", "notificationPreference", "receiveNotifications"
)
SELECT DISTINCT
  md5('notification-post-follow:' || post."id" || ':' || member."id"),
  post."id",
  member."id",
  'following'::"PostNotificationPreference",
  true
FROM "TeamMessageBoardPostCommentThreadSubscriber" AS thread
JOIN "TeamMessageBoardPostComment" AS reply ON reply."id" = thread."commentId"
JOIN "TeamMessageBoardPost" AS post ON post."id" = reply."postId"
JOIN "TeamMember" AS member
  ON member."id" = thread."teamMemberId" AND member."teamId" = post."teamId"
WHERE thread."notificationsMuted" IS NULL AND thread."receiveNotifications" = true
ON CONFLICT ("postId", "teamMemberId") DO UPDATE
SET "notificationPreference" = 'following', "receiveNotifications" = true
WHERE "TeamMessageBoardPostSubscriber"."notificationPreference" = 'default';

UPDATE "TeamMessageBoardPostCommentThreadSubscriber"
SET "notificationsMuted" = NOT "receiveNotifications"
WHERE "notificationsMuted" IS NULL;

UPDATE "Notification"
SET
  "notificationType" = 'new-post-activity',
  "data" = jsonb_set("data", '{workflow}', '"new-post-activity"'::jsonb, true)
WHERE
  "notificationType" IN ('new-post-reply', 'new-post-subreply')
  OR "data"->>'workflow' IN ('new-post-reply', 'new-post-subreply');

UPDATE "Notification"
SET "data" = jsonb_set(
  "data" - 'replyAuthor',
  '{replyAuthors}',
  CASE
    WHEN jsonb_typeof("data"->'replyAuthors') = 'array' THEN "data"->'replyAuthors'
    WHEN jsonb_typeof("data"->'replyAuthor') = 'array' THEN "data"->'replyAuthor'
    WHEN jsonb_typeof("data"->'replyAuthor') = 'object'
      THEN jsonb_build_array("data"->'replyAuthor')
    ELSE '[]'::jsonb
  END,
  true
)
WHERE
  "notificationType" = 'new-post-activity'
  AND "data"->>'workflow' = 'new-post-activity'
  AND "data" ? 'replyAuthor';

ALTER TABLE "TeamMember"
  ALTER COLUMN "notificationMode" SET DEFAULT 'all',
  ALTER COLUMN "notificationMode" SET NOT NULL;

ALTER TABLE "TeamMessageBoardPostSubscriber"
  ALTER COLUMN "notificationPreference" SET DEFAULT 'default',
  ALTER COLUMN "notificationPreference" SET NOT NULL;

ALTER TABLE "TeamMessageBoardPostCommentThreadSubscriber"
  ALTER COLUMN "notificationsMuted" SET DEFAULT false,
  ALTER COLUMN "notificationsMuted" SET NOT NULL;
