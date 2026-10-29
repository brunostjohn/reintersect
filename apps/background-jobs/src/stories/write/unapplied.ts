import type { StoryPassReport } from "#stories/write/analytics";
import type { StoryApplyDropReason, StoryOpDropped } from "#stories/write/applyTypes";
import type { StoryWriterRun } from "#stories/write/loopTypes";
import { Array, Cause, Effect, Option, Record } from "effect";
import { settleStoryTaskCall } from "#stories/task/log";

export type StoryPassLanding = Pick<StoryPassReport, "result" | "applied">;

const POLICY_DROP_REASONS: ReadonlyArray<StoryApplyDropReason> = [
  "owned",
  "uncovered",
  "duplicate",
  "retold",
  "phaseHeld",
  "budgetAfterDrops",
];

export const unappliedOps = ({ result: { outcome }, applied }: StoryPassLanding) =>
  outcome._tag === "Submitted" && Option.isNone(applied.revisionId)
    ? Option.liftPredicate(outcome.ops, Array.isNonEmptyReadonlyArray)
    : Option.none();

const droppedByPolicyOnly = (dropped: ReadonlyArray<StoryOpDropped>) =>
  Array.isNonEmptyReadonlyArray(dropped) &&
  Array.every(dropped, ({ reason }) => Array.contains(POLICY_DROP_REASONS, reason));

export const passNeedsRetry = (landing: StoryPassLanding) =>
  landing.applied.conflicted ||
  (Option.isSome(unappliedOps(landing)) && !droppedByPolicyOnly(landing.applied.dropped));

const droppedReasonCodes = (dropped: ReadonlyArray<StoryOpDropped>) =>
  Array.map(
    Record.toEntries(Array.groupBy(dropped, ({ reason }) => reason)),
    ([reason, same]) => `${reason}: ${same.length}`,
  );

export interface ReportUnappliedPassOptions {
  readonly result: StoryWriterRun;
  readonly dropped: ReadonlyArray<StoryOpDropped>;
  readonly ops: number;
}

export const reportUnappliedPass = Effect.fn("stories.write.unapplied")(function* ({
  result,
  dropped,
  ops,
}: ReportUnappliedPassOptions) {
  const { storyId, pass } = result.ctx;
  const problems = droppedReasonCodes(dropped);
  const byPolicy = droppedByPolicyOnly(dropped);
  const fields = { storyId, pass: pass._tag, ops, dropped: problems };

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.unapplied_ops": ops,
    "stories.write.dropped_by_policy": byPolicy,
  });
  yield* Effect.if(byPolicy, {
    onTrue: () =>
      Effect.logInfo("Policy held back every op of a story writer's accepted update", fields),
    onFalse: () =>
      Effect.logError("A story writer's accepted update changed nothing in the document", fields),
  });
  yield* Effect.transposeMapOption(result.taskLogId, (id) =>
    settleStoryTaskCall({ id, outcome: byPolicy ? "dropped" : "unapplied", problems }),
  ).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Couldn't settle a story writer call that landed nothing", {
        storyId,
        cause: Cause.pretty(cause),
      }),
    ),
  );
});
