import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Duration, Effect, Option, Schema } from "effect";
import { STRUCTURE_WINDOW } from "#chatImport/structure/constants";

const ImportAnchor = Schema.Array(Schema.Struct({ at: Schema.NullOr(Schema.DateFromSelf) }));

const CircleSpans = Schema.Array(
  Schema.Struct({
    teamId: Schema.String,
    messages: Schema.Number,
    newestAt: Schema.DateFromSelf,
    oldestAt: Schema.DateFromSelf,
  }),
);

const ImportedConversations = Schema.Array(
  Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    messages: Schema.Number,
    newestAt: Schema.DateFromSelf,
  }),
);

const loadImportAnchor = Effect.fn("chatImport.structure.loadAnchor")(function* (importId: string) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT max(c."createdAt") AS "at"
    FROM "ChatArchiveMessage" AS m
    JOIN "TeamMessageBoardPostComment" AS c ON c."id" = m."commentId"
    JOIN "CircleStreamEntry" AS e ON e."messageId" = c."id"
    JOIN "Team" AS t ON t."id" = c."teamId"
    WHERE m."importId" = ${importId}
      AND t."kind" = 'chat'
  `);
  const anchors = yield* Schema.decodeUnknown(ImportAnchor)(rows).pipe(Effect.orDie);

  return Option.flatMap(Array.head(anchors), ({ at }) => Option.fromNullable(at));
});

interface WindowScope {
  readonly importId: string;
  readonly after: Date;
}

const loadCircleSpans = Effect.fn("chatImport.structure.loadCircleSpans")(function* ({
  importId,
  after,
}: WindowScope) {
  const db = yield* PrismaService;

  const rows = yield* db.$queryRaw(Prisma.sql`
    SELECT
      c."teamId" AS "teamId",
      count(*)::int AS "messages",
      max(c."createdAt") AS "newestAt",
      min(c."createdAt") AS "oldestAt"
    FROM "ChatArchiveMessage" AS m
    JOIN "TeamMessageBoardPostComment" AS c ON c."id" = m."commentId"
    JOIN "CircleStreamEntry" AS e ON e."messageId" = c."id"
    JOIN "Team" AS t ON t."id" = c."teamId"
    WHERE m."importId" = ${importId}
      AND c."postId" IS NULL
      AND c."filing" = 'machine'
      AND t."kind" = 'chat'
      AND c."createdAt" > ${after}
    GROUP BY c."teamId"
    ORDER BY max(c."createdAt") DESC, c."teamId" ASC
  `);

  return yield* Schema.decodeUnknown(CircleSpans)(rows).pipe(Effect.orDie);
});

const loadImportedConversations = Effect.fn("chatImport.structure.loadImportedConversations")(
  function* ({ importId, after }: WindowScope) {
    const db = yield* PrismaService;

    const rows = yield* db.$queryRaw(Prisma.sql`
      SELECT
        c."teamId" AS "teamId",
        c."postId" AS "postId",
        (count(*) FILTER (WHERE c."createdAt" > ${after}))::int AS "messages",
        max(c."createdAt") AS "newestAt"
      FROM "ChatArchiveMessage" AS m
      JOIN "TeamMessageBoardPostComment" AS c ON c."id" = m."commentId"
      JOIN "CircleStreamEntry" AS e ON e."messageId" = c."id"
      JOIN "Team" AS t ON t."id" = c."teamId"
      JOIN "TeamMessageBoardPost" AS p ON p."id" = c."postId"
      JOIN "ConversationCard" AS card ON card."id" = c."postId"
      WHERE m."importId" = ${importId}
        AND t."kind" = 'chat'
        AND p."mergedIntoPostId" IS NULL
      GROUP BY c."teamId", c."postId"
      HAVING max(c."createdAt") > ${after}
      ORDER BY max(c."createdAt") DESC, c."postId" ASC
    `);

    return yield* Schema.decodeUnknown(ImportedConversations)(rows).pipe(Effect.orDie);
  },
);

export const loadStructureScope = Effect.fn("chatImport.structure.loadScope")(function* (
  importId: string,
) {
  const anchor = yield* loadImportAnchor(importId);

  if (Option.isNone(anchor)) return Option.none();

  const scope = {
    importId,
    after: new Date(anchor.value.getTime() - Duration.toMillis(STRUCTURE_WINDOW)),
  };
  const [spans, conversations] = yield* Effect.all(
    [loadCircleSpans(scope), loadImportedConversations(scope)],
    { concurrency: 2 },
  );

  return Option.some({ anchorAtMs: anchor.value.getTime(), spans, conversations });
});
