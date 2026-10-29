import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadBlock } from "@reintersect/story-doc";
import type { HeldNarrowing } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashMap, HashSet, Option, Record, Schema } from "effect";
import { readersOfGates } from "#stories/access/readers";
import { storyRowGate } from "#stories/write/passes";
import { heldNarrowing } from "./heldGates.ts";

const AnchoredBlockSchema = Schema.Struct({ blockId: Schema.String });

const NO_RECONCILE = { reactionsNarrowed: 0, reactionsDeleted: 0, runAnchorsCleared: 0 };

interface AnchoredRow {
  readonly id: string;
  readonly anchor: unknown;
  readonly gateKey: string;
}

interface GatedPassage {
  readonly id: string;
  readonly gate: StoryGate;
  readonly held: StoryGate | null;
}

interface DecidedPassage extends GatedPassage {
  readonly decision: HeldNarrowing;
}

const gatedPassagesOf = (
  rows: ReadonlyArray<AnchoredRow>,
  blockGates: HashMap.HashMap<string, StoryGate>,
) =>
  Array.filterMap(rows, ({ id, anchor, gateKey }) =>
    Option.map(
      Option.flatMap(Schema.decodeUnknownOption(AnchoredBlockSchema)(anchor), ({ blockId }) =>
        HashMap.get(blockGates, blockId),
      ),
      (gate): GatedPassage => ({ id, gate, held: Option.getOrNull(storyRowGate(gateKey)) }),
    ),
  );

interface DecidePassagesOptions {
  readonly organizationId: string;
  readonly passages: ReadonlyArray<GatedPassage>;
}

const decidePassages = Effect.fn("stories.regate.decidePassages")(function* ({
  organizationId,
  passages,
}: DecidePassagesOptions) {
  const decided = yield* Effect.forEach(
    Record.values(Array.groupBy(passages, ({ gate }) => gate)),
    (sameGate) => {
      const { gate } = Array.headNonEmpty(sameGate);

      return Effect.map(
        heldNarrowing({
          organizationId,
          gate,
          target: gate,
          helds: Array.map(sameGate, ({ held }) => held),
        }),
        (decide) =>
          Array.map(
            sameGate,
            (passage): DecidedPassage => ({
              ...passage,
              decision: decide(passage.held),
            }),
          ),
      );
    },
  );

  return Array.flatten(decided);
});

const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

export interface ReconcileStoryReactionsOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly blocks: ReadonlyArray<StoryReadBlock>;
}

export const reconcileStoryReactions = Effect.fn("stories.regate.reactions")(function* ({
  organizationId,
  storyId,
  blocks,
}: ReconcileStoryReactionsOptions) {
  const db = yield* PrismaService;

  const blockGates = HashMap.fromIterable(
    Array.filterMap(blocks, ({ blockId, gate }) =>
      Option.map(Option.fromNullable(gate), (blockGate) => [blockId, blockGate] as const),
    ),
  );

  if (HashMap.isEmpty(blockGates)) return NO_RECONCILE;

  const reactionRows = yield* db.storyReaction.findMany({
    where: { storyId, story: { organizationId }, anchor: { not: Prisma.DbNull } },
    select: { id: true, anchor: true, gateKey: true },
  });
  const runRows = yield* db.storyAgentRun.findMany({
    where: { storyId, story: { organizationId }, anchor: { not: Prisma.DbNull } },
    select: { id: true, anchor: true, gateKey: true, memberId: true },
  });

  const reactions = yield* decidePassages({
    organizationId,
    passages: gatedPassagesOf(reactionRows, blockGates),
  });
  const runs = gatedPassagesOf(runRows, blockGates);
  const askers = HashMap.fromIterable(
    Array.map(runRows, ({ id, memberId }) => [id, memberId] as const),
  );
  const readers = yield* readersOfGates({
    organizationId,
    gates: Array.dedupe(Array.map(runs, ({ gate }) => gate)),
  });

  const narrowed = Array.filter(reactions, ({ decision }) => decision === "narrow");
  const deleted = Array.filter(reactions, ({ decision }) => decision === "inexpressible");
  const strandedRuns = Array.filter(
    runs,
    ({ id, gate }) =>
      !Option.exists(
        Option.all({ asker: HashMap.get(askers, id), gateReaders: HashMap.get(readers, gate) }),
        ({ asker, gateReaders }) => HashSet.has(gateReaders, asker),
      ),
  );

  yield* Effect.forEach(
    Record.values(Array.groupBy(narrowed, ({ gate }) => gate)),
    (sameGate) =>
      db.storyReaction.updateMany({
        where: { id: { in: idsOf(sameGate) } },
        data: gateColumns(Array.headNonEmpty(sameGate).gate),
      }),
    { discard: true },
  );
  yield* db.storyReaction
    .deleteMany({ where: { id: { in: idsOf(deleted) } } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(deleted)));

  const runAnchorsCleared = yield* Effect.if(Array.isNonEmptyReadonlyArray(strandedRuns), {
    onTrue: () =>
      db.$executeRaw(Prisma.sql`
        UPDATE "StoryAgentRun"
        SET "anchor" = jsonb_set(
            jsonb_set(jsonb_set("anchor", '{exact}', '""'::jsonb), '{prefix}', '""'::jsonb),
            '{suffix}',
            '""'::jsonb
          ),
          "updatedAt" = (now() AT TIME ZONE 'UTC')
        WHERE "id" = ANY(${idsOf(strandedRuns)}::text[])
          AND jsonb_typeof("anchor") = 'object'
          AND (
            COALESCE("anchor"->>'exact', '') <> ''
            OR COALESCE("anchor"->>'prefix', '') <> ''
            OR COALESCE("anchor"->>'suffix', '') <> ''
          )
      `),
    onFalse: () => Effect.succeed(0),
  });

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.regate.reactions_narrowed": narrowed.length,
    "stories.regate.reactions_deleted": deleted.length,
    "stories.regate.run_anchors_cleared": runAnchorsCleared,
  });

  return {
    reactionsNarrowed: narrowed.length,
    reactionsDeleted: deleted.length,
    runAnchorsCleared,
  };
});
