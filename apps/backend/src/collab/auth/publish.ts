import type { StoryAccessChange } from "@reintersect/effect/schema";
import { STORY_ACCESS_CHANNEL, StoryAccessChangeJsonSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Schema } from "effect";

export type { StoryAccessChange } from "@reintersect/effect/schema";
export {
  STORY_ACCESS_CHANNEL,
  StoryAccessChangeJsonSchema,
  StoryAccessChangeSchema,
} from "@reintersect/effect/schema";

export const deliverStoryAccessChange = Effect.fn("collab.access.publish")(function* (
  change: StoryAccessChange,
) {
  const redis = yield* RedisClientService;

  const message = yield* Schema.encode(StoryAccessChangeJsonSchema)(change).pipe(Effect.orDie);
  const receivers = yield* redis
    .subscribe(STORY_ACCESS_CHANNEL)
    .pipe(Effect.flatMap((pubsub) => pubsub.publish(message)));

  yield* Effect.annotateCurrentSpan({
    "collab.access.kind": change._tag,
    "collab.access.receivers": receivers,
  });

  return receivers > 0;
});

export const publishStoryAccessChange = (change: StoryAccessChange) =>
  deliverStoryAccessChange(change).pipe(
    Effect.asVoid,
    Effect.catchTag("RedisError", () =>
      Effect.logWarning("Couldn't publish a story access change", { kind: change._tag }),
    ),
  );
