import type { PairsOptions, ScrubCitingRowsOptions, ScrubStoryRowsOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, Schema } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { scrubBriefSentences, scrubUnsourcedBriefSentences } from "./briefs.ts";
import { briefPairsOf, citationPairsOf, memoryProvenanceFrom } from "./refs.ts";

const StoryIdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

const clearWhereStands = Effect.fn("stories.purge.whereStands")(function* ({
  organizationId,
  pairs,
}: PairsOptions) {
  const db = yield* PrismaService;

  const cleared = yield* db.$queryRaw(Prisma.sql`
    WITH purged AS (
      SELECT entry."kind", entry."id"
      FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
    )
    UPDATE "Story" AS story
    SET "whereStands" = NULL,
      "whereStandsSources" = NULL,
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE story."organizationId" = ${organizationId}
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(story."whereStandsSources") = 'array'
            THEN story."whereStandsSources" ELSE '[]'::jsonb END
        ) AS source(value)
        JOIN purged ON purged."kind" = source.value->>'kind' AND purged."id" = source.value->>'id'
      )
    RETURNING story."id"
  `);

  return yield* Schema.decodeUnknown(StoryIdRowsSchema)(cleared).pipe(Effect.orDie);
});

const scrubRevisionEvidence = Effect.fn("stories.purge.revisionEvidence")(function* ({
  organizationId,
  pairs,
}: PairsOptions) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    WITH purged AS (
      SELECT entry."kind", entry."id"
      FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
    )
    UPDATE "StoryRevisionOp" AS op
    SET "evidence" = (
      SELECT COALESCE(jsonb_agg(kept.value ORDER BY kept.ordinal), '[]'::jsonb)
      FROM jsonb_array_elements(op."evidence") WITH ORDINALITY AS kept(value, ordinal)
      WHERE NOT EXISTS (
        SELECT 1 FROM purged
        WHERE purged."kind" = kept.value->>'kind' AND purged."id" = kept.value->>'id'
      )
    )
    FROM "Story" AS story
    WHERE story."id" = op."storyId"
      AND story."organizationId" = ${organizationId}
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(op."evidence") = 'array' THEN op."evidence" ELSE '[]'::jsonb END
        ) AS cited(value)
        JOIN purged ON purged."kind" = cited.value->>'kind' AND purged."id" = cited.value->>'id'
      )
  `);
});

const scrubPhaseChanges = Effect.fn("stories.purge.phaseChanges")(function* ({
  organizationId,
  pairs,
}: PairsOptions) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    WITH purged AS (
      SELECT entry."kind", entry."id"
      FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
    )
    UPDATE "StoryPhaseChange" AS moved
    SET "evidence" = (
        SELECT COALESCE(jsonb_agg(kept.value ORDER BY kept.ordinal), '[]'::jsonb)
        FROM jsonb_array_elements(moved."evidence") WITH ORDINALITY AS kept(value, ordinal)
        WHERE NOT EXISTS (
          SELECT 1 FROM purged
          WHERE purged."kind" = kept.value->>'kind' AND purged."id" = kept.value->>'id'
        )
      ),
      "why" = NULL
    FROM "Story" AS story
    WHERE story."id" = moved."storyId"
      AND story."organizationId" = ${organizationId}
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(moved."evidence") = 'array' THEN moved."evidence" ELSE '[]'::jsonb END
        ) AS cited(value)
        JOIN purged ON purged."kind" = cited.value->>'kind' AND purged."id" = cited.value->>'id'
      )
  `);
});

const blankRevisionSummaries = Effect.fn("stories.purge.revisionSummaries")(function* ({
  organizationId,
  pairs,
}: PairsOptions) {
  const db = yield* PrismaService;

  return yield* db.$executeRaw(Prisma.sql`
    WITH purged AS (
      SELECT entry."kind", entry."id"
      FROM jsonb_to_recordset(${pairs}::jsonb) AS entry("kind" text, "id" text)
    )
    UPDATE "StoryRevision" AS revision
    SET "summary" = ''
    FROM "Story" AS story
    WHERE story."id" = revision."storyId"
      AND story."organizationId" = ${organizationId}
      AND revision."summary" <> ''
      AND EXISTS (
        SELECT 1
        FROM "StoryRevisionOp" AS op
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(op."evidence") = 'array' THEN op."evidence" ELSE '[]'::jsonb END
        ) AS cited(value)
        JOIN purged ON purged."kind" = cited.value->>'kind' AND purged."id" = cited.value->>'id'
        WHERE op."revisionId" = revision."id"
      )
  `);
});

const dropMemoryFacts = Effect.fn("stories.purge.memoryFacts")(function* ({
  organizationId,
  refs,
}: ScrubStoryRowsOptions) {
  const db = yield* PrismaService;

  const dropped = yield* db.storyMemoryFact.deleteMany({
    where: {
      story: { organizationId },
      memory: { provenance: { some: { OR: [...memoryProvenanceFrom(refs)] } } },
    },
  });

  return dropped.count;
});

export const scrubStoryRows = Effect.fn("stories.purge.rows")(function* ({
  organizationId,
  refs,
  citingStoryIds,
}: ScrubCitingRowsOptions) {
  const scheduling = yield* StoryScheduling;

  const citations = { organizationId, pairs: JSON.stringify(citationPairsOf(refs)) };
  const briefs = { organizationId, pairs: JSON.stringify(briefPairsOf(refs)) };
  const unsourcedBriefs = yield* scrubUnsourcedBriefSentences({
    ...citations,
    storyIds: citingStoryIds,
  });
  const cleared = yield* clearWhereStands(citations);
  const summaries = yield* blankRevisionSummaries(citations);
  const revisionOps = yield* scrubRevisionEvidence(citations);
  const phaseChanges = yield* scrubPhaseChanges(citations);
  const briefRows = yield* Effect.if(Array.isNonEmptyReadonlyArray(briefPairsOf(refs)), {
    onTrue: () => scrubBriefSentences(briefs),
    onFalse: () => Effect.succeed(0),
  });
  const memoryFacts = yield* dropMemoryFacts({ organizationId, refs });

  yield* Effect.forEach(
    cleared,
    ({ id }) => scheduling.markStoryDirty({ storyId: id, urgency: "urgent" }),
    { discard: true },
  );
  yield* Effect.annotateCurrentSpan({
    "stories.purge.where_stands_cleared": cleared.length,
    "stories.purge.revision_summaries": summaries,
    "stories.purge.revision_ops": revisionOps,
    "stories.purge.phase_changes": phaseChanges,
    "stories.purge.briefs": briefRows,
    "stories.purge.unsourced_briefs": unsourcedBriefs,
    "stories.purge.memory_facts": memoryFacts,
  });

  return {
    clearedStoryIds: Array.map(cleared, ({ id }) => id),
    summaries,
    revisionOps,
    phaseChanges,
    briefs: briefRows + unsourcedBriefs,
    memoryFacts,
  };
});
