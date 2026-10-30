import { EXTRACTION_PROMPT_VERSION } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Clock, Effect } from "effect";

const advanceCursorsWhere = (scope: Prisma.Sql, now: Date) => Prisma.sql`
  WITH "newest" AS (
    SELECT DISTINCT ON (event."rootPostId")
      event."rootPostId" AS "postId", event."id" AS "eventId", event."sortPath"
    FROM "ChatArchiveMessage" AS m
    JOIN "CircleStreamEntry" AS entry ON entry."messageId" = m."commentId"
    JOIN "TeamMessageBoardPostEvent" AS event
      ON event."replyId" = m."commentId" AND event."kind" = 'reply'
    WHERE ${scope}
      AND m."materializedAt" IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM "ChatArchiveMessage" AS promoted
        WHERE promoted."postId" = event."rootPostId"
      )
    ORDER BY event."rootPostId", event."sortPath" DESC, event."id" DESC
  )
  INSERT INTO "AgentMemoryPostCursor" (
    "postId", "lastExtractedEventId", "lastExtractedSortPath", "lastWindowHash",
    "lastExtractedAt", "extractionVersion", "attempts", "lastFailureAt", "createdAt", "updatedAt"
  )
  SELECT "postId", "eventId", "sortPath", NULL, NULL, ${EXTRACTION_PROMPT_VERSION}, 0, NULL,
    ${now}::timestamp(3), ${now}::timestamp(3)
  FROM "newest"
  ON CONFLICT ("postId") DO UPDATE SET
    "lastExtractedEventId" = EXCLUDED."lastExtractedEventId",
    "lastExtractedSortPath" = EXCLUDED."lastExtractedSortPath",
    "lastWindowHash" = NULL,
    "lastExtractedAt" = NULL,
    "extractionVersion" = EXCLUDED."extractionVersion",
    "attempts" = 0,
    "lastFailureAt" = NULL,
    "updatedAt" = EXCLUDED."updatedAt"
  WHERE "AgentMemoryPostCursor"."lastExtractedSortPath" IS NULL
    OR "AgentMemoryPostCursor"."lastExtractedSortPath" < EXCLUDED."lastExtractedSortPath"
`;

export const advanceImportedPostMemoryCursors = Effect.fn(
  "chatImport.advanceImportedPostMemoryCursors",
)(function* (importId: string) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const advanced = yield* db.$executeRaw(
    advanceCursorsWhere(Prisma.sql`m."importId" = ${importId}`, now),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.memory_cursors_advanced": advanced,
  });

  return advanced;
});

export const advanceImportedPostMemoryCursor = Effect.fn(
  "chatImport.advanceImportedPostMemoryCursor",
)(function* (postId: string) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const advanced = yield* db.$executeRaw(
    advanceCursorsWhere(Prisma.sql`event."rootPostId" = ${postId}`, now),
  );

  yield* Effect.annotateCurrentSpan({
    "chat_import.memory_cursor_post_id": postId,
    "chat_import.memory_cursors_advanced": advanced,
  });

  return advanced;
});
