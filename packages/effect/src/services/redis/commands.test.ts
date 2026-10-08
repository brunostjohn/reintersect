import { describe, expect, it } from "@effect/vitest";
import { Array, Duration, Effect, Option, pipe, Schema, Stream } from "effect";
import { afterEach, beforeEach } from "vitest";
import { getBunRedis, getRedis, redisTest, resetRedisTest, restoreRedisTest } from "./testHarness";

describe("RedisClientService commands", () => {
  beforeEach(resetRedisTest);
  afterEach(restoreRedisTest);

  it.effect("takes a value with one atomic read and delete", () =>
    redisTest(
      Effect.fn("redis.test.getAndDelete")(function* (redis) {
        const value = yield* redis.getAndDelete("oauth-state");

        expect(value).toBe("cached-value");
        expect(getRedis()?.getdel).toHaveBeenCalledExactlyOnceWith("oauth-state");
      }),
    ),
  );

  it.effect("publishes all messages through the named publisher", () =>
    redisTest(
      Effect.fn("redis.test.publishAll")(function* (redis) {
        const { publishAll } = yield* redis.subscribe("activity");

        yield* publishAll(["first", "second"]);

        expect(getRedis()?.publish).toHaveBeenNthCalledWith(1, "activity", "first");
        expect(getRedis()?.publish).toHaveBeenNthCalledWith(2, "activity", "second");
      }),
    ),
  );

  it.effect("reports publish-all failures with RedisPublishAllCause", () =>
    redisTest(
      Effect.fn("redis.test.publishAllFailure")(function* (redis) {
        getRedis()?.publish.mockRejectedValueOnce(new Error("unavailable"));
        const { publishAll } = yield* redis.subscribe("activity");
        const error = yield* publishAll(["first", "second"]).pipe(Effect.flip);

        expect(error.cause._tag).toBe("RedisPublishAllCause");
        expect(getRedis()?.publish).toHaveBeenCalledTimes(1);
      }),
    ),
  );

  it.effect("publishes schema-encoded JSON through Redis", () =>
    redisTest(
      Effect.fn("redis.test.publishSchema")(function* (redis) {
        const pubSub = yield* redis.subscribe("events");
        const events = pubSub.forSchema(
          Schema.Struct({ id: Schema.String, occurredAt: Schema.Date }),
        );

        yield* events.publish({
          id: "event-id",
          occurredAt: new Date("2026-07-18T12:00:00.000Z"),
        });

        expect(getRedis()?.publish).toHaveBeenCalledExactlyOnceWith(
          "events",
          '{"id":"event-id","occurredAt":"2026-07-18T12:00:00.000Z"}',
        );
      }),
    ),
  );

  it.effect("preserves Redis publishing failures from schema channels", () =>
    redisTest(
      Effect.fn("redis.test.publishSchemaFailure")(function* (redis) {
        getRedis()?.publish.mockRejectedValueOnce(new Error("unavailable"));
        const pubSub = yield* redis.subscribe("events");
        const events = pubSub.forSchema(Schema.Struct({ id: Schema.String }));

        const error = yield* events.publish({ id: "event-id" }).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "RedisError",
          cause: { _tag: "RedisPublishCause" },
        });
      }),
    ),
  );

  it.effect("closes a duplicated connection when subscription acquisition fails", () =>
    redisTest(
      Effect.fn("redis.test.subscribeAcquisitionFailure")(function* (redis) {
        getRedis()?.subscribe.mockRejectedValueOnce(new Error("unavailable"));
        const raw = yield* redis.subscribe("activity");
        const subscription = raw.forSchema(Schema.String);
        const error = yield* subscription.subscribe.pipe(Effect.flip);

        expect(error.cause._tag).toBe("RedisSubscribeCause");
        expect(getRedis()?.unsubscribe).toHaveBeenCalledExactlyOnceWith("activity");
        expect(getRedis()?.quit).toHaveBeenCalledTimes(1);
      }),
    ),
  );

  it.effect("delivers Buffer subscriptions through messageBuffer", () =>
    redisTest(
      Effect.fn("redis.test.subscribeBuffer")(function* (redis) {
        const subscription = yield* redis.subscribeBuffer("binary");
        const stream = yield* subscription.subscribe;
        const resultFiber = yield* Stream.runHead(stream).pipe(Effect.fork);

        const listener = yield* pipe(
          getRedis()?.on.mock.calls ?? [],
          Array.findFirst(([event]) => event === "messageBuffer"),
          Option.flatMap((call) => Option.fromNullable(call[1])),
          Option.filter(
            (candidate): candidate is (...args: Array<unknown>) => unknown =>
              typeof candidate === "function",
          ),
          Option.match({
            onNone: () => Effect.dieMessage("Expected a messageBuffer listener."),
            onSome: Effect.succeed,
          }),
        );

        listener(Buffer.from("binary"), Buffer.from([0, 255, 128, 42]));
        const result = yield* resultFiber;
        const message = yield* Option.match(result, {
          onNone: () => Effect.dieMessage("Expected a binary Redis message."),
          onSome: Effect.succeed,
        });

        expect(message).toStrictEqual(Buffer.from([0, 255, 128, 42]));
      }),
    ),
  );

  it.effect("uses typed binary, scan, and unlink service commands", () =>
    redisTest(
      Effect.fn("redis.test.binaryAndNamespaceCommands")(function* (redis) {
        const bytes = yield* redis.getBytes("binary");
        yield* redis.setBytes("binary", Uint8Array.from([0, 255]));
        const scan = yield* redis.scan({ count: 100, cursor: "0", match: "prefix::*" });
        const unlinked = yield* redis.unlink(["first", "second"]);

        expect(bytes).toStrictEqual(Uint8Array.from([0, 255, 128, 42]));
        expect(getRedis()?.set).toHaveBeenCalledWith("binary", Buffer.from([0, 255]));
        expect(scan).toStrictEqual(["0", ["first", "second"]]);
        expect(unlinked).toBe(2);
      }),
    ),
  );

  it.effect("acquires an absent key with an expiring NX write", () =>
    redisTest(
      Effect.fn("redis.test.setIfAbsentAcquired")(function* (redis) {
        const acquired = yield* redis.setIfAbsent("lock::owner", "held", Duration.seconds(30));

        expect(acquired).toBe(true);
        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith(
          "lock::owner",
          "held",
          "EX",
          30,
          "NX",
        );
      }),
    ),
  );

  it.effect("reports a held key as unacquired instead of overwriting it", () =>
    redisTest(
      Effect.fn("redis.test.setIfAbsentContended")(function* (redis) {
        getRedis()?.set.mockResolvedValueOnce(null);

        const acquired = yield* redis.setIfAbsent("lock::owner", "held", Duration.seconds(30));

        expect(acquired).toBe(false);
      }),
    ),
  );

  it.effect("reports NX write failures with RedisSetCause", () =>
    redisTest(
      Effect.fn("redis.test.setIfAbsentFailure")(function* (redis) {
        getRedis()?.set.mockRejectedValueOnce(new Error("unavailable"));

        const error = yield* redis
          .setIfAbsent("lock::owner", "held", Duration.seconds(30))
          .pipe(Effect.flip);

        expect(error.cause._tag).toBe("RedisSetCause");
      }),
    ),
  );

  it.effect("reads through the runtime client while it is healthy", () => {
    Object.defineProperty(process.versions, "bun", { configurable: true, value: "1.3.12" });

    return redisTest(
      Effect.fn("redis.test.runtimeRead")(function* (redis) {
        const value = yield* redis.get("cache::key");

        expect(value).toBe("cached-value");
        expect(getBunRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache::key");
        expect(getRedis()?.get).not.toHaveBeenCalled();
      }),
    );
  });

  it.effect("falls back to ioredis when the runtime client cannot read", () => {
    Object.defineProperty(process.versions, "bun", { configurable: true, value: "1.3.12" });

    return redisTest(
      Effect.fn("redis.test.runtimeReadFallback")(function* (redis) {
        getBunRedis()?.get.mockRejectedValueOnce(new Error("max number of clients reached"));

        const value = yield* redis.get("cache::key");

        expect(value).toBe("cached-value");
        expect(getBunRedis()?.get).toHaveBeenCalledTimes(1);
        expect(getRedis()?.get).toHaveBeenCalledExactlyOnceWith("cache::key");
      }),
    );
  });

  it.effect("falls back to ioredis when the runtime client cannot write", () => {
    Object.defineProperty(process.versions, "bun", { configurable: true, value: "1.3.12" });

    return redisTest(
      Effect.fn("redis.test.runtimeWriteFallback")(function* (redis) {
        getBunRedis()?.set.mockRejectedValueOnce(new Error("connection closed"));

        yield* redis.set("cache::key", "value", { expire: Duration.seconds(30) });

        expect(getBunRedis()?.set).toHaveBeenCalledTimes(1);
        expect(getRedis()?.set).toHaveBeenCalledExactlyOnceWith("cache::key", "value", "EX", 30);
      }),
    );
  });

  it.effect("pings both Redis clients with Effect.all", () =>
    redisTest(
      Effect.fn("redis.test.ping")(function* (redis) {
        const responses = yield* redis.ping;

        expect(responses).toStrictEqual(["PONG", "PONG"]);
        expect(getRedis()?.ping).toHaveBeenCalledTimes(2);
      }),
    ),
  );
});
