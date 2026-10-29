import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryReadResult } from "@reintersect/story-doc";
import type { StoryAgentRunRecord } from "./types.ts";
import { StoryPassageAnchorSchema } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Data, Effect, Option, Schema, String } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { blocksText } from "./nodes.ts";
import { gateList } from "./release.ts";
import { revertRunWrites, StoryRunRevert } from "./revert.ts";
import { deleteRunRevisions } from "./revision.ts";
import { loadStoryAgentRun, supersedeRun } from "./runState.ts";

export type StoryRetryPrep = Data.TaggedEnum<{
  Ready: { readonly previousAnswer: Option.Option<string> };
  Conflict: Record<never, never>;
  Narrowed: Record<never, never>;
}>;

export const StoryRetryPrep = Data.taggedEnum<StoryRetryPrep>();

const NOTHING_TO_REVERT = StoryRetryPrep.Ready({ previousAnswer: Option.none() });

const answeredBlockIds = (previous: StoryAgentRunRecord) =>
  previous.kind === "prompt"
    ? previous.segmentBlockIds
    : Option.match(Schema.decodeUnknownOption(StoryPassageAnchorSchema)(previous.anchor), {
        onNone: () => [],
        onSome: ({ blockId }) => [blockId],
      });

const previousAnswerOf = (read: StoryReadResult, previous: StoryAgentRunRecord) =>
  Option.liftPredicate(blocksText(read, answeredBlockIds(previous)), String.isNonEmpty);

const appliedPrevious = (run: StoryAgentRunRecord) =>
  Effect.map(
    Option.match(Option.fromNullable(run.retryOfRunId), {
      onNone: () => Effect.succeed(Option.none<StoryAgentRunRecord>()),
      onSome: loadStoryAgentRun,
    }),
    Option.filter(
      (previous: StoryAgentRunRecord) =>
        previous.state === "applied" &&
        previous.storyId === run.storyId &&
        previous.memberId === run.memberId,
    ),
  );

export interface PrepareRetryOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
}

export const prepareRetry = Effect.fn("stories.interactive.prepareRetry")(function* ({
  run,
  gate,
}: PrepareRetryOptions) {
  const collab = yield* StoryCollabClient;

  const previous = yield* appliedPrevious(run);

  if (Option.isNone(previous)) return NOTHING_TO_REVERT;

  const read = yield* collab.read({ storyId: run.storyId, request: { gates: gateList(gate) } });
  const previousAnswer = previousAnswerOf(read, previous.value);
  const revert = yield* revertRunWrites({ run: previous.value, writeIdBase: `${run.id}:revert` });

  if (StoryRunRevert.$is("Narrowed")(revert)) return StoryRetryPrep.Narrowed();
  if (StoryRunRevert.$is("Conflict")(revert)) return StoryRetryPrep.Conflict();

  yield* supersedeRun(previous.value.id);
  yield* deleteRunRevisions({ storyId: run.storyId, writeIds: previous.value.writeIds });

  return StoryRetryPrep.Ready({ previousAnswer });
});
