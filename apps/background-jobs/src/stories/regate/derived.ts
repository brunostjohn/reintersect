import type {
  CitingBlock,
  DerivedBatch,
  DerivedNarrowing,
  DerivedPairsOptions,
  DerivedRowsOptions,
  DropBriefSentencesOptions,
  NarrowDerivedOptions,
  RegateRefGroup,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Effect, HashMap, HashSet, Option, Record, Schema } from "effect";
import { readersOfGates } from "#stories/access/readers";
import { briefPairsOf, citationPairsOf, normalizeEvidenceRefs } from "#stories/purge/refs";
import { coveredStories, storyTargetKey } from "./audience.ts";
import { citedRefs, citesAny } from "./evidenceSql.ts";
import { retireStoryMemories, retractMemoryFacts } from "./memoryFacts.ts";
import { narrowRevisions } from "./revisions.ts";
import { narrowSteers, steersOnBlocks } from "./steers.ts";

const StoryIdRowsSchema = Schema.Array(Schema.Struct({ id: Schema.String }));

const decodeStoryIds = (raw: unknown) =>
  Effect.map(Schema.decodeUnknown(StoryIdRowsSchema)(raw).pipe(Effect.orDie), (rows) =>
    Array.map(rows, ({ id }) => id),
  );

export const derivedBatchesOf = (
  groups: ReadonlyArray<RegateRefGroup>,
  cited: ReadonlyArray<CitingBlock>,
) =>
  Array.map(
    Record.values(Array.groupBy(groups, ({ gate, target }) => `${gate}\u0000${target}`)),
    (sameGate): DerivedBatch => {
      const sourceKeys = HashSet.fromIterable(Array.map(sameGate, ({ sourceKey }) => sourceKey));

      return {
        gate: Array.headNonEmpty(sameGate).gate,
        target: Array.headNonEmpty(sameGate).target,
        refs: normalizeEvidenceRefs(Array.flatMap(sameGate, ({ refs }) => refs)),
        blocks: Array.dedupeWith(
          Array.filterMap(cited, ({ storyId, blockId, sourceKey }) =>
            Option.liftPredicate({ storyId, blockId }, () => HashSet.has(sourceKeys, sourceKey)),
          ),
          (left, right) => left.storyId === right.storyId && left.blockId === right.blockId,
        ),
      };
    },
  );

const citingStories = Effect.fn("stories.regate.citingStories")(function* ({
  organizationId,
  pairs,
}: DerivedPairsOptions) {
  const db = yield* PrismaService;

  return yield* db
    .$queryRaw(Prisma.sql`
      WITH ${citedRefs(pairs)}
      SELECT story."id"
      FROM "Story" AS story
      WHERE story."organizationId" = ${organizationId}
        AND (
          ${citesAny('story."whereStandsSources"')}
          OR EXISTS (
            SELECT 1 FROM "StoryPhaseChange" AS moved
            WHERE moved."storyId" = story."id" AND ${citesAny('moved."evidence"')}
          )
          OR EXISTS (
            SELECT 1 FROM "StoryRevisionOp" AS op
            WHERE op."storyId" = story."id" AND ${citesAny('op."evidence"')}
          )
        )
    `)
    .pipe(Effect.flatMap(decodeStoryIds));
});

const clearWhereStands = Effect.fn("stories.regate.whereStands")(function* ({
  storyIds,
  pairs,
}: DerivedRowsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return Array.empty<string>();

  return yield* db
    .$queryRaw(Prisma.sql`
      WITH ${citedRefs(pairs)}
      UPDATE "Story" AS story
      SET "whereStands" = NULL,
        "whereStandsSources" = NULL,
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE story."id" = ANY(${storyIds}::text[]) AND ${citesAny('story."whereStandsSources"')}
      RETURNING story."id"
    `)
    .pipe(Effect.flatMap(decodeStoryIds));
});

const clearWaitingPeople = Effect.fn("stories.regate.waitingPeople")(function* (
  storyIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return Array.empty<string>();

  return yield* db
    .$queryRaw(Prisma.sql`
      UPDATE "Story" AS story
      SET "waitingOnPersonIds" = ARRAY[]::TEXT[],
        "waitingOnProbablePersonIds" = ARRAY[]::TEXT[],
        "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE story."id" = ANY(${storyIds}::text[]) AND cardinality(story."waitingOnPersonIds") > 0
      RETURNING story."id"
    `)
    .pipe(Effect.flatMap(decodeStoryIds));
});

const clearPhaseWhys = Effect.fn("stories.regate.phaseWhys")(function* ({
  storyIds,
  pairs,
}: DerivedRowsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(storyIds)) return 0;

  return yield* db.$executeRaw(Prisma.sql`
    WITH ${citedRefs(pairs)}
    UPDATE "StoryPhaseChange" AS moved
    SET "why" = NULL
    WHERE moved."storyId" = ANY(${storyIds}::text[])
      AND moved."why" IS NOT NULL
      AND ${citesAny('moved."evidence"')}
  `);
});

const jsonArray = (expression: string) => {
  const value = Prisma.raw(expression);

  return Prisma.sql`CASE WHEN jsonb_typeof(${value}) = 'array' THEN ${value} ELSE '[]'::jsonb END`;
};

const droppedSentence = (sentence: string, storyIds: ReadonlyArray<string>) => Prisma.sql`(
  ${citesAny(`${sentence}->'sources'`)}
  OR (
    NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(${jsonArray(`${sentence}->'sources'`)}) AS source(value)
      WHERE source.value->>'kind' <> 'story'
    )
    AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(${jsonArray(`${sentence}->'storyIds'`)}) AS listed(id)
      WHERE listed.id = ANY(${storyIds}::text[])
    )
  )
)`;

const dropBriefSentences = Effect.fn("stories.regate.briefs")(function* ({
  organizationId,
  batch,
  storyIds,
}: DropBriefSentencesOptions) {
  const db = yield* PrismaService;

  const pairs = briefPairsOf(batch.refs);

  if (!(Array.isNonEmptyReadonlyArray(pairs) || Array.isNonEmptyReadonlyArray(storyIds))) return 0;

  const readers = yield* readersOfGates({ organizationId, gates: [batch.target] });
  const memberIds = Array.fromIterable(
    Option.getOrElse(HashMap.get(readers, batch.target), () => HashSet.empty<string>()),
  );

  return yield* db.$executeRaw(Prisma.sql`
    WITH ${citedRefs(JSON.stringify(pairs))}
    UPDATE "MemberStoryBrief" AS brief
    SET "sentences" = (
        SELECT COALESCE(jsonb_agg(kept.value ORDER BY kept.ordinal), '[]'::jsonb)
        FROM jsonb_array_elements(brief."sentences") WITH ORDINALITY AS kept(value, ordinal)
        WHERE NOT ${droppedSentence("kept.value", storyIds)}
      ),
      "updatedAt" = (now() AT TIME ZONE 'UTC')
    WHERE brief."organizationId" = ${organizationId}
      AND NOT (brief."memberId" = ANY(${memberIds}::text[]))
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements(${jsonArray('brief."sentences"')}) AS sentence(value)
        WHERE ${droppedSentence("sentence.value", storyIds)}
      )
  `);
});

export const narrowDerivedCopies = Effect.fn("stories.regate.derived")(function* ({
  organizationId,
  batch,
}: NarrowDerivedOptions) {
  const pairs = JSON.stringify(citationPairsOf(batch.refs));

  const candidates = yield* citingStories({ organizationId, pairs });
  const covered = yield* coveredStories({
    organizationId,
    storyIds: candidates,
    targets: [batch.target],
  });
  const storyIds = Array.filter(
    candidates,
    (storyId) => !HashSet.has(covered, storyTargetKey(storyId, batch.target)),
  );
  const rows = { organizationId, storyIds, pairs };

  const steers = yield* steersOnBlocks({ organizationId, blocks: batch.blocks });
  const memories = {
    organizationId,
    batch,
    steerIds: Array.map(steers, ({ id }) => id),
    citingStoryIds: Array.dedupe(Array.map(batch.blocks, ({ storyId }) => storyId)),
  };

  const whereStandsCleared = yield* clearWhereStands(rows);
  const waitingPeopleCleared = yield* clearWaitingPeople(storyIds);
  const revisions = yield* narrowRevisions({ ...rows, batch });
  const phaseWhysCleared = yield* clearPhaseWhys(rows);
  const briefsTrimmed = yield* dropBriefSentences({ organizationId, batch, storyIds });
  const memoryFactsRetracted = yield* retractMemoryFacts(memories);
  const memoriesRetired = yield* retireStoryMemories(memories);
  const steering = yield* narrowSteers({ organizationId, batch, steers });

  return {
    whereStandsCleared,
    waitingPeopleCleared,
    revisionsNarrowed: revisions.narrowed,
    revisionsCleared: revisions.cleared,
    phaseWhysCleared,
    briefsTrimmed,
    memoryFactsRetracted,
    memoriesRetired,
    ...steering,
  } satisfies DerivedNarrowing;
});
