import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashSet, Schema } from "effect";

const IdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

export const removedDecisionIds = Effect.fn("stories.removedDecisionIds")(function* (
  decisionIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(decisionIds)) return HashSet.empty<string>();

  const found = yield* db.$queryRaw(Prisma.sql`
    SELECT decision."id"
    FROM "TeamMessageBoardPostDecision" AS decision
    JOIN "TeamMessageBoardPost" AS post ON post."id" = decision."postId"
    WHERE decision."id" = ANY(${[...decisionIds]}::text[])
      AND post."currentDecisionId" IS NULL
      AND NOT EXISTS (
        SELECT 1
        FROM "TeamMessageBoardPostDecision" AS later
        WHERE later."postId" = decision."postId"
          AND (later."createdAt", later."id") > (decision."createdAt", decision."id")
      )
  `);
  const rows = yield* Schema.decodeUnknown(IdRowsSchema)(found).pipe(Effect.orDie);

  return HashSet.fromIterable(Array.map(rows, ({ id }) => id));
});
