import type { StoryMemoryRequest, StorySteersRecorded } from "./types.ts";
import { gateColumns } from "@reintersect/zero/helpers";
import { Effect } from "effect";
import { requestSteerDistill } from "#stories/distill/trigger";
import { scheduleStoryMemory } from "#stories/memory/requests";

export const onSteersRecorded = Effect.fn("stories.edits.onSteersRecorded")(function* ({
  storyId,
  gate,
}: StorySteersRecorded) {
  const requested = yield* requestSteerDistill(storyId);

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "story.gate_kind": gateColumns(gate).gateKind,
    "story.distill_requested": requested,
  });
});

const logStoryMemoryUnrequested = ({ steerId }: StoryMemoryRequest) =>
  Effect.logWarning("Couldn't request a memory for a story steer; it stays a steer only", {
    steerId,
  });

export const requestStoryMemory = Effect.fn("stories.edits.requestStoryMemory")(
  (request: StoryMemoryRequest) =>
    scheduleStoryMemory(request).pipe(
      Effect.catchTags({
        AddJobError: () => logStoryMemoryUnrequested(request),
        GetQueueError: () => logStoryMemoryUnrequested(request),
      }),
    ),
);
