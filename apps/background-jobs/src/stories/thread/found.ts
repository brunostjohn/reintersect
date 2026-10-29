import type { ComposingStory, ThreadJudgeUnit, ThreadTitle } from "./types.ts";
import { Array, Effect, Option } from "effect";
import { attachThread, requestThreadWrite, retitleThread } from "./attach.ts";
import { coveredThreadUnits, settleThreadAudience } from "./audience.ts";
import { titleThread } from "./judge.ts";
import { failWritingStory } from "./settle.ts";

export interface WriteFoundThreadOptions {
  readonly story: ComposingStory;
  readonly units: ReadonlyArray<ThreadJudgeUnit>;
}

const titleFromCovered = Effect.fn("stories.thread.titleFromCovered")(function* ({
  story,
  units,
}: WriteFoundThreadOptions) {
  const covered = yield* coveredThreadUnits({ story, units });

  if (!Array.isNonEmptyReadonlyArray(covered.units)) return Option.none<ThreadTitle>();

  return yield* titleThread({
    organizationId: story.organizationId,
    storyId: story.id,
    request: story.prompt,
    units: covered.units,
    privacy: covered.privacy,
  }).pipe(
    Effect.asSome,
    Effect.catchTag("StoryTaskFailedError", ({ reason }) =>
      Effect.as(
        Effect.logWarning("Couldn't title a found story; kept its working title", {
          storyId: story.id,
          reason,
        }),
        Option.none<ThreadTitle>(),
      ),
    ),
  );
});

export const writeFoundThread = Effect.fn("stories.thread.writeFound")(function* ({
  story,
  units,
}: WriteFoundThreadOptions) {
  const failed = () => failWritingStory(story.id);

  yield* attachThread({ story, units: Array.map(units, ({ candidate }) => candidate) });
  yield* settleThreadAudience(story);

  const named = yield* titleFromCovered({ story, units });

  yield* Effect.transposeMapOption(named, ({ title, emoji }) =>
    retitleThread({ story, title, emoji }),
  );
  yield* requestThreadWrite(story).pipe(
    Effect.catchTags({ AddJobError: failed, GetQueueError: failed }),
  );
});
