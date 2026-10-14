import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Duration, Effect, HashSet, Order, Schema } from "effect";
import { isChatMode } from "#chatImport/chatMode";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { STRUCTURE_WEEK, STRUCTURE_WINDOW } from "#chatImport/structure/constants";
import { encodeStructureState, initialStructureState } from "#chatImport/structure/state";
import { structuringSettings } from "#circleChat/config";

const CircleSpans = Schema.Array(
  Schema.Struct({
    teamId: Schema.String,
    messages: Schema.Number,
    newestAt: Schema.DateFromSelf,
    oldestAt: Schema.DateFromSelf,
  }),
);

const loadCircleSpans = Effect.fn("chatImport.structure.loadCircleSpans")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const windowDays = Duration.toDays(STRUCTURE_WINDOW);
  const rows = yield* db.$queryRaw(Prisma.sql`
    WITH imported AS (
      SELECT c."teamId" AS "teamId", c."createdAt" AS "createdAt"
      FROM "ChatArchiveMessage" AS m
      JOIN "TeamMessageBoardPostComment" AS c ON c."id" = m."commentId"
      JOIN "CircleStreamEntry" AS e ON e."messageId" = c."id"
      JOIN "Team" AS t ON t."id" = c."teamId"
      WHERE m."importId" = ${importId}
        AND c."postId" IS NULL
        AND c."filing" = 'machine'
        AND t."kind" = 'chat'
    ),
    anchor AS (SELECT max("createdAt") AS "at" FROM imported)
    SELECT
      i."teamId" AS "teamId",
      count(*)::int AS "messages",
      max(i."createdAt") AS "newestAt",
      min(i."createdAt") AS "oldestAt"
    FROM imported AS i
    CROSS JOIN anchor AS a
    WHERE i."createdAt" > a."at" - (${windowDays} * interval '1 day')
    GROUP BY i."teamId"
    ORDER BY max(i."createdAt") DESC, i."teamId" ASC
  `);

  return yield* Schema.decodeUnknown(CircleSpans)(rows).pipe(Effect.orDie);
});

export const startStructureBackfill = Effect.fn("chatImport.structure.start")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const structuring = yield* structuringSettings;
  const chatImport = yield* db.chatImport.findUnique({ where: { id: importId } });

  if (chatImport === null || !isChatMode(chatImport) || chatImport.structureStatus !== "idle") {
    return false;
  }

  const spans = yield* loadCircleSpans(importId);
  const allowed =
    structuring.visibility === "visible" && HashSet.has(structuring.sources, chatImport.provider);

  yield* Effect.annotateCurrentSpan({
    "chat_import.id": importId,
    "chat_import.structure.circles": spans.length,
    "chat_import.structure.allowed": allowed,
  });

  if (!(allowed && Array.isNonEmptyReadonlyArray(spans))) {
    yield* db.chatImport.updateMany({
      where: { id: importId, structureStatus: "idle" },
      data: { structureStatus: "skipped" },
    });

    return false;
  }

  const now = new Date(yield* Clock.currentTimeMillis);
  const state = initialStructureState({
    anchorAtMs: Array.max(
      Array.map(spans, ({ newestAt }) => newestAt.getTime()),
      Order.number,
    ),
    oldestAtMs: Array.min(
      Array.map(spans, ({ oldestAt }) => oldestAt.getTime()),
      Order.number,
    ),
    order: Array.map(spans, ({ teamId }) => teamId),
    maxWeeks: Math.ceil(Duration.toMillis(STRUCTURE_WINDOW) / Duration.toMillis(STRUCTURE_WEEK)),
  });
  const claimed = yield* db.chatImport.updateMany({
    where: { id: importId, structureStatus: "idle" },
    data: {
      structureStatus: "queued",
      structureSpentUsd: 0,
      structureMessagesTotal: Array.reduce(spans, 0, (total, { messages }) => total + messages),
      structureMessagesDone: 0,
      structureConversations: 0,
      structureStep: 0,
      structureStartedAt: now,
      structureCompletedAt: null,
    },
  });

  if (claimed.count === 0) return false;

  yield* db.chatImportPrivate.upsert({
    where: { importId },
    create: { importId, structureState: encodeStructureState(state) },
    update: { structureState: encodeStructureState(state) },
  });
  yield* scheduling.structure({ importId, step: 0 });

  return true;
});
