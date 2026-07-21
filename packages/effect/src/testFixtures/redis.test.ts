import type { RedisPubSub, RedisSchemaPubSub, RedisStringPubSub } from "@/services/redis";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Queue, Schema, Stream } from "effect";
import { expectTypeOf } from "vitest";
import { RedisClientService } from "@/services/redis";
import { RedisTest } from "./redis";
import { redisFixtureTest, runRedisConnectionCommand } from "./redis/testing";

type StringPubSub = Effect.Effect.Success<ReturnType<RedisClientService["subscribe"]>>;
type BufferPubSub = Effect.Effect.Success<ReturnType<RedisClientService["subscribeBuffer"]>>;
type BufferPubSubHasForSchema = "forSchema" extends keyof BufferPubSub ? true : false;

describe("RedisTestLayer pub/sub", () => {
  it("exports named pub/sub contracts without schema support on Buffer channels", () => {
    expectTypeOf<StringPubSub>().toEqualTypeOf<RedisStringPubSub>();
    expectTypeOf<BufferPubSub>().toMatchTypeOf<RedisPubSub<Buffer<ArrayBufferLike>>>();
    expectTypeOf<BufferPubSubHasForSchema>().toEqualTypeOf<false>();
  });

  it.effect("direct publish delivers and records the message", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.publish")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const { publish, subscribe } = yield* redis.subscribe("activity");
        const stream = yield* subscribe;
        const received = yield* Stream.toQueueOfElements(stream);
        yield* Effect.yieldNow();
        const delivered = yield* publish("payload");
        const message = yield* Queue.take(received);

        expect(delivered).toBe(1);
        expect(message).toStrictEqual(Exit.succeed("payload"));
        expect(yield* test.getPublished).toStrictEqual([
          { channel: "activity", message: "payload" },
        ]);
      })(),
    ),
  );

  it.effect("MULTI publish delivers after exec", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.multiPublish")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const { subscribe } = yield* redis.subscribe("activity");
        const stream = yield* subscribe;
        const received = yield* Stream.toQueueOfElements(stream);
        yield* Effect.yieldNow();
        yield* runRedisConnectionCommand(() =>
          redis.getConnection.multi().publish("activity", "queued").exec(),
        );
        const message = yield* Queue.take(received);

        expect(message).toStrictEqual(Exit.succeed("queued"));
        expect(yield* test.getPublished).toStrictEqual([
          { channel: "activity", message: "queued" },
        ]);
      })(),
    ),
  );

  it.effect("publishAll records and delivers every message", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.publishAll")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const { publishAll, subscribe } = yield* redis.subscribe("activity");
        const stream = yield* subscribe;
        const received = yield* Stream.toQueueOfElements(stream);
        yield* Effect.yieldNow();
        const published = yield* publishAll(["one", "two"]);
        const first = yield* Queue.take(received);
        const second = yield* Queue.take(received);

        expect(published).toBe(true);
        expect([first, second]).toStrictEqual([Exit.succeed("one"), Exit.succeed("two")]);
        expect(yield* test.getPublished).toStrictEqual([
          { channel: "activity", message: "one" },
          { channel: "activity", message: "two" },
        ]);
      })(),
    ),
  );

  it.effect("round-trips schema values and records their JSON representation", () =>
    redisFixtureTest(
      Effect.gen(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;
        const EventSchema = Schema.Struct({ id: Schema.String, occurredAt: Schema.Date });

        const raw = yield* redis.subscribe("events");
        const events = raw.forSchema(EventSchema);
        const stream = yield* events.subscribe;
        const received = yield* Stream.toQueueOfElements(stream);
        yield* Effect.yieldNow();

        expectTypeOf(events).toEqualTypeOf<
          RedisSchemaPubSub<Schema.Schema.Type<typeof EventSchema>, never>
        >();

        const event = {
          id: "event-id",
          occurredAt: new Date("2026-07-18T12:00:00.000Z"),
        };
        yield* events.publish(event);
        const message = yield* Queue.take(received);

        expect(message).toStrictEqual(Exit.succeed(event));
        expect(yield* test.getPublished).toStrictEqual([
          {
            channel: "events",
            message: '{"id":"event-id","occurredAt":"2026-07-18T12:00:00.000Z"}',
          },
        ]);
      }),
    ),
  );
});
