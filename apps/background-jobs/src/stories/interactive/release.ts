import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryAgentOp } from "@reintersect/story-doc";
import type { StoryAgentRunRecord } from "./types.ts";
import { type Array, Effect, Option } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import { askedPromptOf, draftPrompt } from "./nodes.ts";
import { writeRunOps } from "./writes.ts";

export const gateList = (gate: StoryGate | null) => Option.toArray(Option.fromNullable(gate));

export interface ReleasePromptOptions {
  readonly run: StoryAgentRunRecord;
  readonly gate: StoryGate | null;
}

export const releasePrompt = Effect.fn("stories.interactive.releasePrompt")(function* ({
  run,
  gate,
}: ReleasePromptOptions) {
  const collab = yield* StoryCollabClient;

  const read = yield* collab.read({ storyId: run.storyId, request: { gates: gateList(gate) } });
  const prompt = Option.flatMap(Option.fromNullable(run.promptBlockId), (blockId) =>
    askedPromptOf(read, blockId, run.id),
  );
  const ops: Array.NonEmptyReadonlyArray<StoryAgentOp> = [
    { _tag: "cancelStream", streamId: run.id },
    ...Option.toArray(
      Option.map(
        Option.all({ prompt, blockId: Option.fromNullable(run.promptBlockId) }),
        ({ prompt: located, blockId }): StoryAgentOp => ({
          _tag: "replaceBlock",
          blockId,
          expectedHash: located.hash,
          block: draftPrompt(located.node),
        }),
      ),
    ),
  ];

  yield* writeRunOps({
    run,
    writeId: `${run.id}:release`,
    passGate: gate,
    revisionId: null,
    ops,
    durability: "applied",
  });
  yield* Effect.annotateCurrentSpan("stories.interactive.prompt_restored", Option.isSome(prompt));
});

export const releasePromptQuietly = (options: ReleasePromptOptions) => {
  const quiet = (error: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't restore a story prompt", {
      runId: options.run.id,
      error: error._tag,
    });

  return releasePrompt(options).pipe(
    Effect.catchTags({
      StoryCollabUnavailableError: quiet,
      StoryCollabNotConfiguredError: quiet,
      StoryCollabNotFoundError: quiet,
      StoryCollabRejectedError: quiet,
      StoryCollabDecodeError: quiet,
    }),
  );
};
