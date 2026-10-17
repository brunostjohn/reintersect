import { describe, expect, it } from "@effect/vitest";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { Clock, Duration, Effect, Layer, Option, TestClock } from "effect";
import {
  GENERATION_HEARTBEAT_TTL,
  generationHeartbeatKey,
  isGenerationAlive,
  trackGenerationHeartbeat,
} from "./generationHeartbeat";

const CHAT_ID = "heartbeat-conversation";
const STREAM_ID = "heartbeat-stream";

const RUN = { chatId: CHAT_ID, streamId: STREAM_ID };

interface StoredValue {
  readonly expiresAt: Option.Option<number>;
  readonly value: string;
}

const redisFixture = () => {
  const store = new Map<string, StoredValue>();
  const writes: string[] = [];
  const deletes: string[] = [];

  const readStored = Effect.fn("test.redis.read")(function* (key: string) {
    const now = yield* Clock.currentTimeMillis;
    const stored = Option.fromNullable(store.get(key));

    return Option.filter(stored, ({ expiresAt }) =>
      Option.match(expiresAt, { onNone: () => true, onSome: (at) => at > now }),
    );
  });

  const layer = Layer.succeed(RedisClientService, {
    delete: (key: string) =>
      Effect.sync(() => {
        deletes.push(key);
        store.delete(key);

        return 1;
      }),
    has: (key: string) => readStored(key).pipe(Effect.map(Option.isSome)),
    set: (key: string, value: string | object, options?: { readonly expire?: Duration.Duration }) =>
      Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        const serialized = typeof value === "string" ? value : JSON.stringify(value);

        writes.push(key);
        store.set(key, {
          expiresAt: Option.map(
            Option.fromNullable(options?.expire),
            (expire) => Duration.toMillis(expire) + now,
          ),
          value: serialized,
        });

        return true as const;
      }),
  } as unknown as RedisClientService);

  return { deletes, layer, store, writes };
};

describe("generationHeartbeat", () => {
  it.effect(
    "writes the heartbeat before the run returns and refreshes it every ten seconds",
    () => {
      const redis = redisFixture();

      return Effect.scoped(
        Effect.gen(function* () {
          yield* trackGenerationHeartbeat(RUN);

          expect(redis.writes).toStrictEqual([generationHeartbeatKey(RUN)]);

          yield* TestClock.adjust(Duration.seconds(10));

          expect(redis.writes).toHaveLength(2);

          yield* TestClock.adjust(Duration.seconds(20));

          expect(redis.writes).toHaveLength(4);
          expect(yield* isGenerationAlive(RUN)).toBe(true);
        }),
      ).pipe(Effect.provide(redis.layer));
    },
  );

  it.effect("deletes the heartbeat when the run ends", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      yield* Effect.scoped(trackGenerationHeartbeat(RUN));

      expect(redis.deletes).toStrictEqual([generationHeartbeatKey(RUN)]);
      expect(yield* isGenerationAlive(RUN)).toBe(false);
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect(
    "lets the heartbeat expire thirty seconds after a worker dies without a finalizer",
    () => {
      const redis = redisFixture();

      return Effect.gen(function* () {
        const client = yield* RedisClientService;

        yield* client.set(generationHeartbeatKey(RUN), "0", { expire: GENERATION_HEARTBEAT_TTL });

        expect(yield* isGenerationAlive(RUN)).toBe(true);

        yield* TestClock.adjust(Duration.seconds(29));

        expect(yield* isGenerationAlive(RUN)).toBe(true);

        yield* TestClock.adjust(Duration.seconds(2));

        expect(yield* isGenerationAlive(RUN)).toBe(false);
      }).pipe(Effect.provide(redis.layer));
    },
  );

  it.effect("reports a stream that never wrote a heartbeat as dead", () => {
    const redis = redisFixture();

    return Effect.gen(function* () {
      expect(yield* isGenerationAlive({ chatId: CHAT_ID, streamId: "other-stream" })).toBe(false);
    }).pipe(Effect.provide(redis.layer));
  });
});
