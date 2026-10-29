import type { StoryOp } from "#stories/write/contract";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { DistillPassReport, DistillStory } from "./types.ts";
import { Array, Effect, HashMap, HashSet, Match, Number, Option, pipe } from "effect";
import { applyWriterPass, NOTHING_APPLIED } from "#stories/write/apply";
import { applyReaderSetPass } from "#stories/write/applyReaders";
import { buildPassContext } from "#stories/write/context";
import { STORY_UPDATE_MAX_OPS } from "#stories/write/contract";
import { passGateKey } from "#stories/write/cursor";
import { STORY_WRITER_SKIPPED_MODEL } from "#stories/write/idle";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { loadStoryPassFacts, readerSets, storyRowGate } from "#stories/write/passes";
import { simulateOps } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";
import { finalizeVoice, validateUpdate } from "#stories/write/validate/index";
import { targetBlockIds } from "#stories/write/validate/targets";
import { loadDeadCites } from "./deadCites.ts";
import { historyEras } from "./eras.ts";
import { writeEras } from "./history.ts";
import { citationCleanupOps } from "./hygiene.ts";
import { STORY_DISTILL_PROMPT_VERSION } from "./prompt.ts";
import { recordDistillStage } from "./report.ts";

export const STORY_DISTILL_FOLD_SUMMARY = "Folded older History into one entry per period.";

export const STORY_DISTILL_CLEANUP_SUMMARY =
  "Removed citations to sources that aren't in the story anymore.";

export const STORY_DISTILL_BOTH_SUMMARY =
  "Folded older History and removed citations to sources that aren't in the story anymore.";

const isFold = (op: StoryOp) => op.kind === "FoldHistory";

const summaryOf = (ops: ReadonlyArray<StoryOp>) =>
  Match.value({ folds: Array.some(ops, isFold), cleanups: !Array.every(ops, isFold) }).pipe(
    Match.when({ folds: true, cleanups: true }, () => STORY_DISTILL_BOTH_SUMMARY),
    Match.when({ folds: true }, () => STORY_DISTILL_FOLD_SUMMARY),
    Match.orElse(() => STORY_DISTILL_CLEANUP_SUMMARY),
  );

export interface DistillPassOptions {
  readonly story: DistillStory;
  readonly pass: StoryPass;
}

export const distillPass = Effect.fn("stories.distill.pass")(function* ({
  story,
  pass,
}: DistillPassOptions) {
  const { organizationId, storyId } = story;
  const { ctx, lastActivityAt } = yield* buildPassContext({ organizationId, storyId, pass });

  const dead = yield* loadDeadCites({ organizationId, storyId, evidence: ctx.evidence });
  const eras = historyEras({ ctx, dead });
  const written = yield* writeEras({ story, ctx, eras });

  const folded = HashSet.fromIterable(
    Array.flatMap(written.ops, (op) => (op.kind === "FoldHistory" ? op.blockIds : [])),
  );
  const cleanups = citationCleanupOps({ ctx, dead, skip: folded });
  const ops = Array.take(
    [...written.ops, ...Array.map(cleanups, ({ op }) => op)],
    STORY_UPDATE_MAX_OPS,
  );
  const unchanged = {
    pass,
    before: ctx.blocks,
    after: ctx.blocks,
    applied: NOTHING_APPLIED,
    erasFolded: 0,
    citationsRemoved: 0,
    costUsd: written.costUsd,
    lastActivityAt,
  } satisfies DistillPassReport;

  if (!Array.isNonEmptyReadonlyArray(ops)) return unchanged;

  yield* recordDistillStage({
    story,
    output: {
      stage: "citations",
      gateKey: passGateKey(pass),
      deadCites: HashSet.size(dead),
      cleanups: Array.map(cleanups, ({ op, removed }) => ({
        blockIds: targetBlockIds(op),
        kind: op.kind,
        removed,
      })),
    },
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(cleanups)));

  const checked = validateUpdate(ctx, { ops, summary: summaryOf(ops) });

  yield* Effect.logWarning("Dropped distill ops that the writer's checks refused", {
    storyId,
    pass: pass._tag,
    submitted: ops.length,
    kept: checked.ops.length,
    problems: Array.dedupe(Array.map(checked.problems, ({ kind }) => kind)),
  }).pipe(Effect.when(() => checked.ops.length < ops.length));

  if (!Array.isNonEmptyReadonlyArray(checked.ops)) return unchanged;

  const voiced = finalizeVoice({ ops: checked.ops, summary: summaryOf(checked.ops) });

  const result: StoryWriterPassResult = {
    outcome: StoryWriterOutcome.Submitted({
      ops: voiced.ops,
      drops: checked.drops,
      problems: checked.problems,
      summary: voiced.summary,
    }),
    ctx,
    costUsd: written.costUsd,
    latencyMs: written.latencyMs,
    steps: written.model === STORY_WRITER_SKIPPED_MODEL ? 0 : 1,
    toolCalls: 0,
    repaired: written.repaired,
    model: written.model,
    promptVersion: STORY_DISTILL_PROMPT_VERSION,
  };
  const applied = yield* pass._tag === "Readers"
    ? applyReaderSetPass({ reason: "distill", result })
    : applyWriterPass({ reason: "distill", result });

  const removedBy = HashMap.fromIterable(
    Array.flatMap(cleanups, ({ op, removed }) =>
      Array.map(targetBlockIds(op), (blockId) => [blockId, removed] as const),
    ),
  );
  const cleaned = pipe(
    applied.applied,
    Array.filter(({ op }) => !isFold(op)),
    Array.flatMap(({ op }) => targetBlockIds(op)),
  );

  return {
    ...unchanged,
    after: simulateOps({
      blocks: ctx.blocks,
      ops: Array.map(applied.applied, ({ index, op }) => ({ index, op })),
      pass,
    }),
    applied,
    erasFolded: Array.filter(applied.applied, ({ op }) => isFold(op)).length,
    citationsRemoved: Number.sumAll(
      Array.filterMap(cleaned, (blockId) => HashMap.get(removedBy, blockId)),
    ),
  } satisfies DistillPassReport;
});

export const distillStoryDoc = Effect.fn("stories.distill.doc")(function* (story: DistillStory) {
  const facts = yield* loadStoryPassFacts({
    organizationId: story.organizationId,
    storyId: story.storyId,
  });

  const gates = pipe(
    facts.story.doc?.gates ?? [],
    Array.filterMap(({ gate }) => Option.flatMap(storyRowGate(gate), Option.fromNullable)),
    Array.filter((gate) => !HashSet.has(facts.coverage.gates, gate)),
  );

  return yield* Effect.forEach(
    [
      StoryPass.Audience(),
      ...Array.map(readerSets(gates, facts.readerKeys), (set) => StoryPass.Readers({ gates: set })),
    ],
    (pass) => distillPass({ story, pass }),
  );
});
