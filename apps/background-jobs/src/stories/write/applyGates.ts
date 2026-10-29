import type { ProvenanceSource } from "@reintersect/tiptap/isomorphic";
import type { RefGate } from "#stories/regate/types";
import type { StoryOpDropped } from "#stories/write/applyTypes";
import type { StoryOp } from "#stories/write/contract";
import type { StoryEvidenceEntry, StoryOpAt, StoryPassContext } from "#stories/write/types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { filterCovered } from "#stories/access/covers";
import { audienceOf } from "#stories/assign/candidates";
import { duplicateInserts, retoldInserts } from "#stories/write/applyDedupe";
import { provenanceKey, readBlockSources } from "#stories/write/blockList";
import { storyOpCites } from "#stories/write/ops";
import { StoryPassStoryNotFoundError } from "#stories/write/passes";
import { loadPassScope, storyCoverage } from "#stories/write/scope";
import { currentSourceGates } from "#stories/write/sourceGates";
import { ownershipDrops } from "#stories/write/validate/ownership";
import { opTargets } from "#stories/write/validate/targets";
import { STORY_AUDIENCE_SELECT } from "#stories/write/writerAccess";

export const STORY_RECHECKED_SUMMARY = "Updated the story.";

export interface EvidenceRecheck {
  readonly organizationId: string;
  readonly sourceGates: ReadonlyMap<string, ReadonlyArray<RefGate>>;
  readonly uncovered: HashSet.HashSet<string>;
  readonly narrowedBlocks: HashSet.HashSet<string>;
  readonly narrowed: boolean;
}

export const recheckEvidence = Effect.fn("stories.write.recheckEvidence")(function* (
  ctx: StoryPassContext,
) {
  const db = yield* PrismaService;

  const story = yield* db.story
    .findFirst({
      where: { id: ctx.storyId },
      select: { organizationId: true, ...STORY_AUDIENCE_SELECT },
    })
    .pipe(
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new StoryPassStoryNotFoundError({ storyId: ctx.storyId })),
      ),
    );
  const audience = yield* Option.match(audienceOf(story), {
    onNone: () => Effect.dieMessage(`Story ${ctx.storyId} has an audience kind without its id`),
    onSome: Effect.succeed,
  });
  const { organizationId } = story;
  const entries = Array.fromIterable(ctx.evidence.values());
  const blocks = readBlockSources(ctx.read);

  const current = yield* currentSourceGates({
    organizationId,
    sources: [
      ...Array.map(entries, ({ provenance }) => provenance),
      ...Array.flatMap(blocks, (block) => block.sources),
    ],
  });
  const currentOf = (source: ProvenanceSource) =>
    Array.map(current.get(provenanceKey(source)) ?? [], ({ target }) => target);
  const gatesOf = ({ gate, provenance }: StoryEvidenceEntry) => [gate, ...currentOf(provenance)];
  const blockGatesOf = ({ sources }: (typeof blocks)[number]) => Array.flatMap(sources, currentOf);
  const candidateGates = Array.dedupe([
    ...Array.getSomes(Array.map(Array.flatMap(entries, gatesOf), Option.fromNullable)),
    ...Array.flatMap(blocks, blockGatesOf),
  ]);
  const audienceCovered = yield* filterCovered({
    organizationId,
    audience,
    gates: [Option.none(), ...Array.map(candidateGates, (gate) => Option.some(gate))],
  });
  const { covered } = yield* loadPassScope({
    organizationId,
    pass: ctx.pass,
    coverage: storyCoverage({ audience, covered: audienceCovered }),
    candidateGates,
  });

  const coveredNow = (entry: StoryEvidenceEntry) => Array.every(gatesOf(entry), covered);
  const shown = Array.filter(entries, ({ gate }) => ctx.covered(gate));
  const narrowed = Array.filter(shown, (entry) => !coveredNow(entry));
  const uncovered = Array.filter(
    entries,
    (entry) => !(ctx.covered(entry.gate) && coveredNow(entry)),
  );
  const narrowedBlocks = Array.filter(
    blocks,
    (block) => !Array.every(blockGatesOf(block), covered),
  );

  yield* Effect.annotateCurrentSpan({
    "story.id": ctx.storyId,
    "stories.write.recheck_entries": entries.length,
    "stories.write.recheck_narrowed": narrowed.length,
    "stories.write.recheck_narrowed_blocks": narrowedBlocks.length,
  });

  return {
    organizationId,
    sourceGates: current,
    uncovered: HashSet.fromIterable(Array.map(uncovered, ({ key }) => key)),
    narrowedBlocks: HashSet.fromIterable(Array.map(narrowedBlocks, ({ blockId }) => blockId)),
    narrowed:
      Array.isNonEmptyReadonlyArray(narrowed) || Array.isNonEmptyReadonlyArray(narrowedBlocks),
  } satisfies EvidenceRecheck;
});

interface CitesUncoveredOptions {
  readonly ctx: StoryPassContext;
  readonly op: StoryOp;
  readonly recheck: EvidenceRecheck;
}

const citesUncovered = ({
  ctx,
  op,
  recheck: { uncovered, narrowedBlocks, narrowed },
}: CitesUncoveredOptions) =>
  (narrowed && op.kind === "Retitle") ||
  Array.some(storyOpCites(op), (key) => HashSet.has(uncovered, key)) ||
  Array.some(opTargets(ctx, op).blocks, ({ blockId }) => HashSet.has(narrowedBlocks, blockId));

export interface PreWriteDropsOptions {
  readonly ctx: StoryPassContext;
  readonly ops: ReadonlyArray<StoryOpAt>;
  readonly recheck: EvidenceRecheck;
}

export const preWriteDrops = ({ ctx, ops, recheck }: PreWriteDropsOptions) => {
  const owned = HashSet.fromIterable(Array.map(ownershipDrops(ctx, ops), ({ opIndex }) => opIndex));
  const duplicates = duplicateInserts(ctx, ops);
  const retold = retoldInserts(ctx, ops);

  return Array.filterMap(ops, ({ index, op }) =>
    pipe(
      Option.liftPredicate("owned" as const, () => HashSet.has(owned, index)),
      Option.orElse(() =>
        Option.liftPredicate("uncovered" as const, () => citesUncovered({ ctx, op, recheck })),
      ),
      Option.orElse(() =>
        Option.liftPredicate("duplicate" as const, () => HashSet.has(duplicates, index)),
      ),
      Option.orElse(() =>
        Option.liftPredicate("retold" as const, () => HashSet.has(retold, index)),
      ),
      Option.map((reason): StoryOpDropped => ({ index, op, reason })),
    ),
  );
};
