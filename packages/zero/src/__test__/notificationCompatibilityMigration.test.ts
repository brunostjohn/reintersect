import { readFileSync } from "node:fs";
import { describe, expect, it } from "@effect/vitest";
import { PGlite } from "@electric-sql/pglite";
import { Effect } from "effect";

const migrationSql = readFileSync(
  new URL(
    "../../../database/prisma/migrations/20260903120000_remove_notification_compatibility/migration.sql",
    import.meta.url,
  ),
  "utf8",
);

const fixtureSql = `
  CREATE TYPE "TeamNotificationMode" AS ENUM ('all', 'relevant');
  CREATE TYPE "PostNotificationPreference" AS ENUM ('default', 'following', 'muted');
  CREATE TABLE "TeamMember" (
    "id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL,
    "notificationMode" "TeamNotificationMode", "subscribed" BOOLEAN DEFAULT true
  );
  CREATE TABLE "TeamMessageBoardPost" ("id" TEXT PRIMARY KEY, "teamId" TEXT NOT NULL);
  CREATE TABLE "TeamMessageBoardPostComment" ("id" TEXT PRIMARY KEY, "postId" TEXT NOT NULL);
  CREATE TABLE "TeamMessageBoardPostSubscriber" (
    "id" TEXT PRIMARY KEY, "postId" TEXT NOT NULL, "teamMemberId" TEXT NOT NULL,
    "notificationPreference" "PostNotificationPreference",
    "receiveNotifications" BOOLEAN NOT NULL DEFAULT true,
    "hasUnreadActivity" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenActivityId" TEXT, "lastSeenReplyId" TEXT, "lastSeenReplyTime" TIMESTAMP,
    UNIQUE ("postId", "teamMemberId")
  );
  CREATE TABLE "TeamMessageBoardPostCommentThreadSubscriber" (
    "id" TEXT PRIMARY KEY, "commentId" TEXT NOT NULL, "teamMemberId" TEXT NOT NULL,
    "notificationsMuted" BOOLEAN, "receiveNotifications" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenSubreplyId" TEXT, "lastSeenSubreplyTime" TIMESTAMP
  );
  CREATE TABLE "Notification" ("id" TEXT PRIMARY KEY, "notificationType" TEXT, "data" JSONB);
  INSERT INTO "TeamMember" VALUES ('member', 'circle', NULL, true), ('foreign', 'elsewhere', 'all', true);
  INSERT INTO "TeamMessageBoardPost" ("id", "teamId")
    SELECT name, 'circle' FROM unnest(ARRAY[
      'absent', 'default', 'following', 'muted', 'legacy-muted', 'legacy-following',
      'canonical-unmuted', 'canonical-muted', 'legacy-thread-muted', 'foreign'
    ]) AS name;
  INSERT INTO "TeamMessageBoardPostComment" SELECT 'reply-' || "id", "id" FROM "TeamMessageBoardPost";
  INSERT INTO "TeamMessageBoardPostComment" VALUES ('second-reply', 'absent');
  INSERT INTO "TeamMessageBoardPostSubscriber"
    ("id", "postId", "teamMemberId", "notificationPreference", "receiveNotifications",
     "hasUnreadActivity", "lastSeenActivityId", "lastSeenReplyId", "lastSeenReplyTime")
  VALUES
    ('existing-default', 'default', 'member', 'default', false, true, 'activity', 'seen-reply', '2026-08-01'),
    ('existing-following', 'following', 'member', 'following', true, false, NULL, NULL, NULL),
    ('existing-muted', 'muted', 'member', 'muted', false, false, NULL, NULL, NULL),
    ('existing-legacy-muted', 'legacy-muted', 'member', NULL, false, false, NULL, NULL, NULL),
    ('existing-legacy-following', 'legacy-following', 'member', NULL, true, false, NULL, NULL, NULL);
  INSERT INTO "TeamMessageBoardPostCommentThreadSubscriber"
    ("id", "commentId", "teamMemberId", "notificationsMuted", "receiveNotifications")
    SELECT 'thread-' || "id", 'reply-' || "id", 'member', NULL, true
    FROM "TeamMessageBoardPost" WHERE "id" IN (
      'absent', 'default', 'following', 'muted', 'legacy-muted', 'legacy-following'
    );
  INSERT INTO "TeamMessageBoardPostCommentThreadSubscriber" VALUES
    ('duplicate', 'second-reply', 'member', NULL, true, 'seen-subreply', '2026-08-02'),
    ('canonical-unmuted', 'reply-canonical-unmuted', 'member', false, true, NULL, NULL),
    ('canonical-muted', 'reply-canonical-muted', 'member', true, true, NULL, NULL),
    ('legacy-thread-muted', 'reply-legacy-thread-muted', 'member', NULL, false, NULL, NULL),
    ('foreign', 'reply-foreign', 'foreign', NULL, true, NULL, NULL);
  INSERT INTO "Notification" VALUES
    ('object', 'new-post-reply', '{"workflow":"new-post-reply","replyAuthor":{"id":"one"},"postId":"post"}'),
    ('array', 'new-post-subreply', '{"workflow":"new-post-subreply","replyAuthor":[{"id":"one"},{"id":"two"}]}'),
    ('canonical', 'new-post-activity', '{"workflow":"new-post-activity","replyAuthors":[{"id":"canonical"}],"replyAuthor":{"id":"old"}}'),
    ('canonical-only', 'new-post-activity', '{"workflow":"new-post-activity","replyAuthors":[{"id":"canonical"}]}'),
    ('workflow-only', 'other', '{"workflow":"new-post-reply","replyAuthor":{"id":"one"}}'),
    ('unrelated', 'new-direct-message', '{"workflow":"new-direct-message","replyAuthor":{"id":"keep"}}');
`;

describe("notification compatibility migration", () => {
  it.scoped(
    "preserves preferences and history while canonicalizing legacy follows and authors",
    () =>
      Effect.gen(function* () {
        const db = yield* Effect.acquireRelease(
          Effect.sync(() => new PGlite()),
          (database) => Effect.promise(() => database.close()),
        );

        yield* Effect.promise(() => db.exec(fixtureSql));
        yield* Effect.promise(() => db.exec(migrationSql));

        const subscribers = yield* Effect.promise(() =>
          db.query(
            `SELECT "postId", "notificationPreference" FROM "TeamMessageBoardPostSubscriber" ORDER BY "postId"`,
          ),
        );
        expect(subscribers.rows).toEqual([
          { postId: "absent", notificationPreference: "following" },
          { postId: "default", notificationPreference: "following" },
          { postId: "following", notificationPreference: "following" },
          { postId: "legacy-following", notificationPreference: "following" },
          { postId: "legacy-muted", notificationPreference: "muted" },
          { postId: "muted", notificationPreference: "muted" },
        ]);

        const preserved = yield* Effect.promise(() =>
          db.query(`SELECT "id", "hasUnreadActivity", "lastSeenActivityId", "lastSeenReplyId",
          "lastSeenReplyTime"::text FROM "TeamMessageBoardPostSubscriber" WHERE "postId" = 'default'`),
        );
        expect(preserved.rows).toEqual([
          {
            id: "existing-default",
            hasUnreadActivity: true,
            lastSeenActivityId: "activity",
            lastSeenReplyId: "seen-reply",
            lastSeenReplyTime: "2026-08-01 00:00:00",
          },
        ]);

        const thread = yield* Effect.promise(() =>
          db.query(`SELECT "notificationsMuted", "lastSeenSubreplyId", "lastSeenSubreplyTime"::text
          FROM "TeamMessageBoardPostCommentThreadSubscriber" WHERE "id" = 'duplicate'`),
        );
        expect(thread.rows).toEqual([
          {
            notificationsMuted: false,
            lastSeenSubreplyId: "seen-subreply",
            lastSeenSubreplyTime: "2026-08-02 00:00:00",
          },
        ]);
        const mutedThreads = yield* Effect.promise(() =>
          db.query(
            `SELECT "id" FROM "TeamMessageBoardPostCommentThreadSubscriber" WHERE "notificationsMuted" ORDER BY "id"`,
          ),
        );
        expect(mutedThreads.rows).toEqual([
          { id: "canonical-muted" },
          { id: "legacy-thread-muted" },
        ]);

        const notifications = yield* Effect.promise(() =>
          db.query(`SELECT * FROM "Notification" ORDER BY "id"`),
        );
        expect(notifications.rows).toEqual([
          {
            id: "array",
            notificationType: "new-post-activity",
            data: { workflow: "new-post-activity", replyAuthors: [{ id: "one" }, { id: "two" }] },
          },
          {
            id: "canonical",
            notificationType: "new-post-activity",
            data: { workflow: "new-post-activity", replyAuthors: [{ id: "canonical" }] },
          },
          {
            id: "canonical-only",
            notificationType: "new-post-activity",
            data: { workflow: "new-post-activity", replyAuthors: [{ id: "canonical" }] },
          },
          {
            id: "object",
            notificationType: "new-post-activity",
            data: { workflow: "new-post-activity", replyAuthors: [{ id: "one" }], postId: "post" },
          },
          {
            id: "unrelated",
            notificationType: "new-direct-message",
            data: { workflow: "new-direct-message", replyAuthor: { id: "keep" } },
          },
          {
            id: "workflow-only",
            notificationType: "new-post-activity",
            data: { workflow: "new-post-activity", replyAuthors: [{ id: "one" }] },
          },
        ]);

        yield* Effect.promise(() =>
          db.exec(`INSERT INTO "TeamMember" ("id", "teamId") VALUES ('new', 'circle')`),
        );
        const modes = yield* Effect.promise(() =>
          db.query(`SELECT "id", "notificationMode" FROM "TeamMember" ORDER BY "id"`),
        );
        expect(modes.rows).toEqual([
          { id: "foreign", notificationMode: "all" },
          { id: "member", notificationMode: "relevant" },
          { id: "new", notificationMode: "all" },
        ]);
        const legacyColumns = yield* Effect.promise(() =>
          db.query(`SELECT table_name, column_name FROM information_schema.columns
          WHERE table_schema = 'public' AND column_name IN ('subscribed', 'receiveNotifications')
          ORDER BY table_name`),
        );
        expect(legacyColumns.rows).toEqual([
          { table_name: "TeamMember", column_name: "subscribed" },
          {
            table_name: "TeamMessageBoardPostCommentThreadSubscriber",
            column_name: "receiveNotifications",
          },
          { table_name: "TeamMessageBoardPostSubscriber", column_name: "receiveNotifications" },
        ]);

        yield* Effect.promise(() =>
          db.exec(`
            UPDATE "TeamMember" SET "subscribed" = true WHERE "id" = 'member';
            UPDATE "TeamMessageBoardPostSubscriber" SET "receiveNotifications" = true
            WHERE "id" = 'existing-following';
            UPDATE "TeamMessageBoardPostCommentThreadSubscriber" SET "receiveNotifications" = true
            WHERE "id" = 'duplicate';
          `),
        );
      }),
  );
});
