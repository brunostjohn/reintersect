import type { ResolveMergeChainOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Option, pipe, Schema } from "effect";

export const MERGE_CHAIN_HOPS = 5;

const ChainRowsSchema = Schema.Array(
  Schema.Struct({ id: Schema.String, mergedIntoStoryId: Schema.NullOr(Schema.String) }),
);

export const resolveMergeChain = Effect.fn("stories.merge.chain")(function* ({
  organizationId,
  storyId,
  intoStoryId,
}: ResolveMergeChainOptions) {
  const db = yield* PrismaService;

  const found = yield* db.$queryRaw(Prisma.sql`
    WITH RECURSIVE "chain" AS (
      SELECT "id", "mergedIntoStoryId", 0 AS "hops"
      FROM "Story"
      WHERE "id" = ${intoStoryId} AND "organizationId" = ${organizationId}
      UNION ALL
      SELECT "story"."id", "story"."mergedIntoStoryId", "chain"."hops" + 1
      FROM "Story" AS "story"
      JOIN "chain" ON "story"."id" = "chain"."mergedIntoStoryId"
      WHERE "chain"."hops" < ${MERGE_CHAIN_HOPS} AND "story"."organizationId" = ${organizationId}
    )
    SELECT "id", "mergedIntoStoryId" FROM "chain" ORDER BY "hops"
  `);
  const rows = yield* Schema.decodeUnknown(ChainRowsSchema)(found).pipe(Effect.orDie);
  const ids = Array.map(rows, ({ id }) => id);

  yield* Effect.annotateCurrentSpan("stories.merge.chain_length", rows.length);

  return pipe(
    Array.last(rows),
    Option.filter(({ mergedIntoStoryId }) => mergedIntoStoryId === null),
    Option.filter(() => !Array.contains(ids, storyId)),
    Option.flatMap(() => Option.liftPredicate(ids, Array.isNonEmptyArray)),
  );
});
