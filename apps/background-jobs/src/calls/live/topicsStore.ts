import { CALL_LIVE_TOPICS_TTL, callLiveTopicsKey } from "@reintersect/effect/calls";
import { CallTopicsWire } from "@reintersect/effect/schema/callLive";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Array, Effect, Equal, HashSet, Option, pipe, Schema } from "effect";

const StoredTopicsSchema = Schema.parseJson(CallTopicsWire);

const topicSet = (topics: ReadonlyArray<string>) =>
  HashSet.fromIterable(Array.map(topics, (topic) => topic.toLowerCase()));

const storedTopics = Effect.fn("calls.live.topics.stored")(function* (callId: string) {
  const redis = yield* RedisClientService;

  const stored = yield* redis.get(callLiveTopicsKey(callId));

  return yield* Option.match(Option.fromNullable(stored), {
    onNone: () => Effect.succeed(Option.none<CallTopicsWire>()),
    onSome: (json) =>
      Schema.decodeUnknown(StoredTopicsSchema)(json).pipe(
        Effect.map(Option.some),
        Effect.catchTag("ParseError", (error) =>
          Effect.logWarning("Dropped unreadable live topics", { callId, error }).pipe(
            Effect.as(Option.none<CallTopicsWire>()),
          ),
        ),
      ),
  });
});

export const readLiveTopics = Effect.fn("calls.live.topics.read")(function* (callId: string) {
  const stored = yield* storedTopics(callId).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Could not read the live topics", { callId, error }).pipe(
        Effect.as(Option.none<CallTopicsWire>()),
      ),
    ),
  );

  return Option.match(stored, {
    onNone: () => Array.empty<string>(),
    onSome: ({ topics }) => topics,
  });
});

export interface WriteLiveTopicsOptions {
  readonly callId: string;
  readonly topics: ReadonlyArray<string>;
  readonly atMs: number;
}

export const writeLiveTopics = Effect.fn("calls.live.topics.write")(function* ({
  callId,
  topics,
  atMs,
}: WriteLiveTopicsOptions) {
  const redis = yield* RedisClientService;

  if (!Array.isNonEmptyReadonlyArray(topics)) return Option.none<CallTopicsWire>();

  const previous = yield* storedTopics(callId);

  if (
    Option.exists(previous, (stored) => Equal.equals(topicSet(stored.topics), topicSet(topics)))
  ) {
    return Option.none<CallTopicsWire>();
  }

  const next: CallTopicsWire = {
    revision: pipe(
      previous,
      Option.map(({ revision }) => revision + 1),
      Option.getOrElse(() => 1),
    ),
    topics,
    atMs,
  };
  const encoded = yield* Schema.encode(StoredTopicsSchema)(next).pipe(Effect.orDie);

  yield* redis.set(callLiveTopicsKey(callId), encoded, { expire: CALL_LIVE_TOPICS_TTL });

  return Option.some(next);
});
