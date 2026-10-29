import type { ApplyCascadeOutcomeOptions } from "./types.ts";
import { Array, Effect, HashMap } from "effect";
import { StoryScheduling } from "#stories/scheduling";
import { addPoolGrowth, addRejudge, STORY_POOL_DETECTION_THRESHOLD } from "./pool.ts";

export const applyCascadeOutcome = Effect.fn("stories.jobs.applyCascadeOutcome")(function* ({
  organizationId,
  roomKey,
  outcome,
}: ApplyCascadeOutcomeOptions) {
  const scheduling = yield* StoryScheduling;

  const grown = Array.filter(HashMap.toEntries(outcome.poolGrowth), ([, count]) => count > 0);

  yield* Effect.forEach(outcome.windowSignals, (signal) => scheduling.markStoryDirty(signal), {
    discard: true,
  });
  yield* addRejudge({ organizationId, roomKey, unitKeys: outcome.rejudge });
  yield* Effect.forEach(
    grown,
    ([room, count]) =>
      Effect.flatMap(addPoolGrowth({ organizationId, roomKey: room, count }), (pooled) =>
        scheduling
          .requestDetection({ organizationId, roomKey: room, trigger: "pool" })
          .pipe(Effect.when(() => pooled >= STORY_POOL_DETECTION_THRESHOLD)),
      ),
    { discard: true },
  );

  yield* Effect.annotateCurrentSpan({
    "stories.assign.room": roomKey,
    "stories.assign.window_signals": outcome.windowSignals.length,
    "stories.assign.rejudge": outcome.rejudge.length,
    "stories.assign.assigned": outcome.assignments.length,
  });
});
