import type { StoryAgentRunRecord } from "./types.ts";
import { Array, Data, Effect, Option } from "effect";
import { restoresOnlyCovered } from "./restored.ts";
import { loadUndoRecord } from "./revision.ts";
import { appliedOp, writeRunOps } from "./writes.ts";

export type StoryRunRevert = Data.TaggedEnum<{
  Reverted: Record<never, never>;
  Conflict: Record<never, never>;
  Narrowed: Record<never, never>;
}>;

export const StoryRunRevert = Data.taggedEnum<StoryRunRevert>();

export interface RevertRunWritesOptions {
  readonly run: StoryAgentRunRecord;
  readonly writeIdBase: string;
}

export const revertRunWrites = Effect.fn("stories.interactive.revert")(function* ({
  run,
  writeIdBase,
}: RevertRunWritesOptions) {
  const records = yield* Effect.forEach(run.writeIds, loadUndoRecord);

  const found = Option.flatMap(Option.all(records), (all) =>
    Option.liftPredicate(all, Array.isNonEmptyReadonlyArray),
  );

  if (Option.isNone(found)) return StoryRunRevert.Conflict();

  const restorable = yield* restoresOnlyCovered({
    organizationId: run.story.organizationId,
    storyId: run.storyId,
    records: found.value,
  });

  if (!restorable) return StoryRunRevert.Narrowed();

  const reverted = yield* Effect.forEach(found.value, (record, index) =>
    writeRunOps({
      run,
      writeId: `${writeIdBase}:${index}`,
      passGate: record.passGate,
      revisionId: null,
      ops: [{ _tag: "revertWrite", writeId: record.writeId, changes: record.changes }],
      durability: "persisted",
    }).pipe(Effect.map((result) => Option.isSome(appliedOp(result, 0)))),
  );

  yield* Effect.annotateCurrentSpan("stories.interactive.reverted", reverted.length);

  return Array.every(reverted, (applied) => applied)
    ? StoryRunRevert.Reverted()
    : StoryRunRevert.Conflict();
});
