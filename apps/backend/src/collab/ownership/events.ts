import { RedisClientService } from "@reintersect/effect/services/redis";
import { Effect, Schema, Stream } from "effect";

export const STORY_OWNER_EVENTS_CHANNEL = "reintersect::collab::owner";

export const StoryOwnerEventSchema = Schema.Union(
  Schema.TaggedStruct("RoomsStale", {
    storyId: Schema.NonEmptyString,
    rooms: Schema.optionalWith(Schema.Array(Schema.NonEmptyString), { exact: true }),
  }),
  Schema.TaggedStruct("OwnerReleased", { storyId: Schema.NonEmptyString }),
);

export type StoryOwnerEvent = typeof StoryOwnerEventSchema.Type;

export const StoryOwnerEventJsonSchema = Schema.parseJson(StoryOwnerEventSchema);

export const publishStoryOwnerEvent = Effect.fn("collab.owner.publishEvent")(
  function* (event: StoryOwnerEvent) {
    const redis = yield* RedisClientService;

    const message = yield* Schema.encode(StoryOwnerEventJsonSchema)(event).pipe(Effect.orDie);
    const receivers = yield* redis
      .subscribe(STORY_OWNER_EVENTS_CHANNEL)
      .pipe(Effect.flatMap((pubsub) => pubsub.publish(message)));

    yield* Effect.annotateCurrentSpan({
      storyId: event.storyId,
      "collab.owner.event": event._tag,
      "collab.owner.receivers": receivers,
    });
  },
  (effect, event) =>
    effect.pipe(
      Effect.catchTag("RedisError", () =>
        Effect.logWarning("Couldn't publish a story owner event", {
          storyId: event.storyId,
          kind: event._tag,
        }),
      ),
    ),
);

export const storyOwnerEvents = Effect.gen(function* () {
  const redis = yield* RedisClientService;

  const pubsub = yield* redis.subscribe(STORY_OWNER_EVENTS_CHANNEL);
  const messages = yield* pubsub.subscribe;

  return Stream.filterMap(messages, (message) =>
    Schema.decodeOption(StoryOwnerEventJsonSchema)(message),
  );
});

export const STORY_EDITORS_CHANNEL = "reintersect::collab::editors";

export const StoryEditorsMessageSchema = Schema.Struct({
  storyId: Schema.NonEmptyString,
  room: Schema.NonEmptyString,
  memberId: Schema.NonEmptyString,
  blockIds: Schema.Array(Schema.NonEmptyString),
  at: Schema.NonNegativeInt,
});

export type StoryEditorsMessage = typeof StoryEditorsMessageSchema.Type;

const StoryEditorsJsonSchema = Schema.parseJson(StoryEditorsMessageSchema);

export const publishStoryEditors = Effect.fn("collab.editors.publish")(function* (
  message: StoryEditorsMessage,
) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(StoryEditorsJsonSchema)(message).pipe(Effect.orDie);

  yield* Effect.annotateCurrentSpan({
    storyId: message.storyId,
    "collab.editors.blocks": message.blockIds.length,
  });
  yield* redis
    .subscribe(STORY_EDITORS_CHANNEL)
    .pipe(Effect.flatMap((pubsub) => pubsub.publish(encoded)));
});

export const storyEditorMessages = Effect.gen(function* () {
  const redis = yield* RedisClientService;

  const pubsub = yield* redis.subscribe(STORY_EDITORS_CHANNEL);
  const messages = yield* pubsub.subscribe;

  return Stream.filterMap(messages, (message) =>
    Schema.decodeOption(StoryEditorsJsonSchema)(message),
  );
});
