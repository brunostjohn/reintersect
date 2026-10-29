import { STORY_ACCESS_CHANNEL, StoryAccessChangeJsonSchema } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Schema } from "effect";

export const publishStoryAudienceMoved = Effect.fn("stories.regate.publishAudienceMoved")(
  function* (storyId: string) {
    const redis = yield* RedisClientService;

    const message = yield* Schema.encode(StoryAccessChangeJsonSchema)({
      _tag: "story",
      storyId,
    }).pipe(Effect.orDie);
    const receivers = yield* redis
      .subscribe(STORY_ACCESS_CHANNEL)
      .pipe(Effect.flatMap((pubsub) => pubsub.publish(message)));

    yield* Effect.annotateCurrentSpan({
      "story.id": storyId,
      "collab.access.receivers": receivers,
    });
  },
  Effect.catchTag("RedisError", () =>
    Effect.logWarning("Couldn't tell open story views that the audience moved"),
  ),
);
