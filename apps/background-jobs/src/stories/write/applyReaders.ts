import type { StoryGate } from "@reintersect/effect/schema";
import type {
  ApplyWriterPassOptions,
  StoryOpDropped,
  StoryPassApplied,
} from "#stories/write/applyTypes";
import type { StoryWriterPassResult } from "#stories/write/loopTypes";
import type { StoryOpAt } from "#stories/write/types";
import { Array, Effect, Option } from "effect";
import { applyWriterPass, NOTHING_APPLIED } from "#stories/write/apply";
import { StoryWriterOutcome } from "#stories/write/loopTypes";
import { placePrivateInserts, splitByGate } from "#stories/write/readerSet";
import { StoryPass } from "#stories/write/types";

const remapApplied = (applied: StoryPassApplied, ops: ReadonlyArray<StoryOpAt>) => {
  const original = (index: number) =>
    Option.getOrElse(
      Option.map(Array.get(ops, index), (at) => at.index),
      () => index,
    );

  return {
    ...applied,
    applied: Array.map(applied.applied, (written) => ({
      ...written,
      index: original(written.index),
    })),
    dropped: Array.map(applied.dropped, (drop) => ({ ...drop, index: original(drop.index) })),
  } satisfies StoryPassApplied;
};

export interface ApplyByGateOptions<E, R> {
  readonly result: StoryWriterPassResult;
  readonly apply: (
    result: StoryWriterPassResult,
    gate: StoryGate,
  ) => Effect.Effect<StoryPassApplied, E, R>;
}

export const applyByGate = Effect.fn("stories.write.applyByGate")(function* <E, R>({
  result,
  apply,
}: ApplyByGateOptions<E, R>) {
  const { ctx, outcome } = result;

  if (outcome._tag !== "Submitted") return NOTHING_APPLIED;

  const placed = placePrivateInserts(ctx, outcome.ops);
  const { byGate, unplaced } = splitByGate(
    ctx,
    Array.map(placed, (op, index) => ({ index, op })),
  );

  const parts = yield* Effect.forEach(byGate, ({ gate, ops }, position) =>
    Effect.map(
      apply(
        {
          ...result,
          ctx: { ...ctx, pass: StoryPass.Gate({ gate }) },
          outcome: StoryWriterOutcome.Submitted({
            ...outcome,
            ops: Array.map(ops, ({ op }) => op),
          }),
          costUsd: position === 0 ? result.costUsd : null,
          latencyMs: position === 0 ? result.latencyMs : 0,
          steps: position === 0 ? result.steps : 0,
          toolCalls: position === 0 ? result.toolCalls : 0,
        },
        gate,
      ),
      (applied) => remapApplied(applied, ops),
    ),
  );

  return {
    revisionId: Option.firstSomeOf(Array.map(parts, ({ revisionId }) => revisionId)),
    applied: Array.flatMap(parts, (part) => part.applied),
    dropped: [
      ...Array.flatMap(parts, (part) => part.dropped),
      ...Array.map(
        unplaced,
        ({ index, op }): StoryOpDropped => ({ index, op, reason: "unsupported" }),
      ),
    ],
    conflicted: Array.some(parts, (part) => part.conflicted),
    phaseMove: Option.none(),
  } satisfies StoryPassApplied;
});

export const applyReaderSetPass = ({ reason, result }: ApplyWriterPassOptions) =>
  applyByGate({ result, apply: (gateResult) => applyWriterPass({ reason, result: gateResult }) });
