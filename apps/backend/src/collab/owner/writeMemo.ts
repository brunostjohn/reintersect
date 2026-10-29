import type { StoryOpResult } from "@reintersect/story-doc";
import type { StoryAppliedWrite } from "#collab/types";
import { StoryBlockIdSchema, StoryRejectReasonSchema } from "@reintersect/story-doc";
import { Array, Deferred, Effect, HashSet, Option, Schema } from "effect";
import {
  emptyWriteIndex,
  makeWriteTicket,
  rememberWrite,
  STORY_WRITE_IDEMPOTENCY_CAPACITY,
} from "#collab/owner/writes";

export const StoryWriteMemoSchema = Schema.Struct({
  writeId: Schema.String,
  coreSeq: Schema.NonNegativeInt,
  results: Schema.Array(
    Schema.Union(
      Schema.TaggedStruct("applied", {
        opIndex: Schema.NonNegativeInt,
        blockIds: Schema.Array(StoryBlockIdSchema),
      }),
      Schema.TaggedStruct("rejected", {
        opIndex: Schema.NonNegativeInt,
        reason: StoryRejectReasonSchema,
      }),
    ),
  ),
});

export type StoryWriteMemo = typeof StoryWriteMemoSchema.Type;

const memoResultOf = (result: StoryOpResult): StoryWriteMemo["results"][number] =>
  result._tag === "applied"
    ? { _tag: "applied", opIndex: result.opIndex, blockIds: result.blockIds }
    : result;

export const decodeWriteMemo = (stored: unknown) =>
  Array.filterMap(
    Option.getOrElse(Schema.decodeUnknownOption(Schema.Array(Schema.Unknown))(stored), () => []),
    (entry) => Schema.decodeUnknownOption(StoryWriteMemoSchema)(entry),
  );

interface AppendWriteMemoOptions {
  readonly stored: unknown;
  readonly writes: ReadonlyArray<StoryAppliedWrite>;
  readonly coreSeq: number;
}

export const appendWriteMemo = ({ stored, writes, coreSeq }: AppendWriteMemoOptions) => {
  const added = Array.map(writes, ({ writeId, results }) => ({
    writeId,
    coreSeq,
    results: Array.map(results, memoResultOf),
  }));
  const addedIds = HashSet.fromIterable(Array.map(added, ({ writeId }) => writeId));
  const kept = Array.filter(
    decodeWriteMemo(stored),
    ({ writeId }) => !HashSet.has(addedIds, writeId),
  );

  return Array.takeRight([...kept, ...added], STORY_WRITE_IDEMPOTENCY_CAPACITY);
};

export const replayedResult = ({ coreSeq, results }: StoryWriteMemo) => ({
  coreSeq,
  results: Array.map(results, (result) =>
    result._tag === "applied" ? { ...result, before: [], after: [], inverse: [] } : result,
  ),
});

export const seededWriteIndex = (memo: ReadonlyArray<StoryWriteMemo>) =>
  Effect.reduce(memo, emptyWriteIndex(), (index, entry) =>
    Effect.gen(function* () {
      const ticket = yield* makeWriteTicket;
      const result = replayedResult(entry);

      yield* Deferred.succeed(ticket.applied, result);
      yield* Deferred.succeed(ticket.persisted, result);

      return rememberWrite({ index, writeId: entry.writeId, ticket, queued: HashSet.empty() });
    }),
  );
