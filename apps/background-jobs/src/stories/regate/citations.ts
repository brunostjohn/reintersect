import type { CitingBlock, CitingBlocksOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { STORY_EVIDENCE_REF_KINDS } from "#stories/jobs/contract";

const CitationHitsSchema = Schema.Array(
  Schema.Struct({
    storyId: Schema.String,
    blockId: Schema.String,
    sourceKey: Schema.String,
    kind: Schema.Literal(...STORY_EVIDENCE_REF_KINDS),
    id: Schema.String,
  }),
);

export const citingBlocks = Effect.fn("stories.regate.citingBlocks")(function* ({
  organizationId,
  groups,
}: CitingBlocksOptions) {
  const db = yield* PrismaService;

  const wanted = Array.flatMap(groups, ({ sourceKey, refs }) =>
    Array.map(refs, ({ kind, id }) => ({ kind, id, sourceKey })),
  );

  if (!Array.isNonEmptyReadonlyArray(wanted)) return Array.empty<CitingBlock>();

  const rows = yield* db.$queryRaw(Prisma.sql`
    WITH wanted AS (
      SELECT entry."kind", entry."id", entry."sourceKey"
      FROM jsonb_to_recordset(${JSON.stringify(wanted)}::jsonb)
        AS entry("kind" text, "id" text, "sourceKey" text)
    )
    SELECT DISTINCT citation."storyId", citation."blockId", wanted."sourceKey",
      wanted."kind", wanted."id"
    FROM "StoryCitation" AS citation
    JOIN wanted ON wanted."kind" = citation."refKind" AND wanted."id" = citation."refId"
    JOIN "StoryDoc" AS doc ON doc."storyId" = citation."storyId"
    WHERE citation."organizationId" = ${organizationId}
      AND doc."absorbedIntoStoryId" IS NULL
    ORDER BY citation."storyId", citation."blockId", wanted."sourceKey", wanted."kind", wanted."id"
  `);
  const hits = yield* Schema.decodeUnknown(CitationHitsSchema)(rows).pipe(Effect.orDie);

  yield* Effect.annotateCurrentSpan("stories.regate.citation_hits", hits.length);

  return Array.map(
    hits,
    ({ storyId, blockId, sourceKey, kind, id }): CitingBlock => ({
      storyId,
      blockId,
      sourceKey,
      ref: { kind, id },
    }),
  );
});
