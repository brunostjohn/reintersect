WITH best AS (
  SELECT DISTINCT ON ("postId", "teamMemberId")
         "postId", "teamMemberId", "lastSeenReplyId", "lastSeenReplyTime"
  FROM "TeamMessageBoardPostSubscriber"
  WHERE "lastSeenReplyTime" IS NOT NULL
  ORDER BY "postId", "teamMemberId", "lastSeenReplyTime" DESC
),
keeper AS (
  SELECT DISTINCT ON ("postId", "teamMemberId") id, "postId", "teamMemberId"
  FROM "TeamMessageBoardPostSubscriber"
  ORDER BY "postId", "teamMemberId",
           "receiveNotifications" DESC,
           "lastSeenReplyTime" DESC NULLS LAST,
           id
)
UPDATE "TeamMessageBoardPostSubscriber" s
SET "lastSeenReplyId" = best."lastSeenReplyId",
    "lastSeenReplyTime" = best."lastSeenReplyTime"
FROM keeper, best
WHERE s.id = keeper.id
  AND best."postId" = keeper."postId"
  AND best."teamMemberId" = keeper."teamMemberId"
  AND (s."lastSeenReplyTime" IS NULL OR s."lastSeenReplyTime" < best."lastSeenReplyTime");

WITH keeper AS (
  SELECT DISTINCT ON ("postId", "teamMemberId") id
  FROM "TeamMessageBoardPostSubscriber"
  ORDER BY "postId", "teamMemberId",
           "receiveNotifications" DESC,
           "lastSeenReplyTime" DESC NULLS LAST,
           id
)
DELETE FROM "TeamMessageBoardPostSubscriber"
WHERE id NOT IN (SELECT id FROM keeper);

WITH best AS (
  SELECT DISTINCT ON ("commentId", "teamMemberId")
         "commentId", "teamMemberId", "lastSeenSubreplyId", "lastSeenSubreplyTime"
  FROM "TeamMessageBoardPostCommentThreadSubscriber"
  WHERE "lastSeenSubreplyTime" IS NOT NULL
  ORDER BY "commentId", "teamMemberId", "lastSeenSubreplyTime" DESC
),
keeper AS (
  SELECT DISTINCT ON ("commentId", "teamMemberId") id, "commentId", "teamMemberId"
  FROM "TeamMessageBoardPostCommentThreadSubscriber"
  ORDER BY "commentId", "teamMemberId",
           "receiveNotifications" DESC,
           "lastSeenSubreplyTime" DESC NULLS LAST,
           id
)
UPDATE "TeamMessageBoardPostCommentThreadSubscriber" s
SET "lastSeenSubreplyId" = best."lastSeenSubreplyId",
    "lastSeenSubreplyTime" = best."lastSeenSubreplyTime"
FROM keeper, best
WHERE s.id = keeper.id
  AND best."commentId" = keeper."commentId"
  AND best."teamMemberId" = keeper."teamMemberId"
  AND (s."lastSeenSubreplyTime" IS NULL OR s."lastSeenSubreplyTime" < best."lastSeenSubreplyTime");

WITH keeper AS (
  SELECT DISTINCT ON ("commentId", "teamMemberId") id
  FROM "TeamMessageBoardPostCommentThreadSubscriber"
  ORDER BY "commentId", "teamMemberId",
           "receiveNotifications" DESC,
           "lastSeenSubreplyTime" DESC NULLS LAST,
           id
)
DELETE FROM "TeamMessageBoardPostCommentThreadSubscriber"
WHERE id NOT IN (SELECT id FROM keeper);

-- DropIndex
DROP INDEX "TeamMessageBoardPostCommentThreadSubscriber_commentId_teamM_idx";

-- DropIndex
DROP INDEX "TeamMessageBoardPostSubscriber_postId_teamMemberId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostCommentThreadSubscriber_commentId_teamM_key" ON "TeamMessageBoardPostCommentThreadSubscriber"("commentId", "teamMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMessageBoardPostSubscriber_postId_teamMemberId_key" ON "TeamMessageBoardPostSubscriber"("postId", "teamMemberId");
