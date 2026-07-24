import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { RedisClientService } from "@/services/redis";
import { RedisTest } from "@/testFixtures/redis";
import { redisFixtureTest, runRedisConnectionCommand } from "@/testFixtures/redis/testing";

describe("RedisTestLayer raw connection", () => {
  it.effect("supports pipelined SET NX claims and DEL releases", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.pipelineClaims")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const first = yield* runRedisConnectionCommand(() =>
          redis.getConnection.pipeline().set("digest-key", "first", "NX").exec(),
        );
        const second = yield* runRedisConnectionCommand(() =>
          redis.getConnection.pipeline().set("digest-key", "second", "NX").exec(),
        );
        const released = yield* runRedisConnectionCommand(() =>
          redis.getConnection.pipeline().del("digest-key").exec(),
        );

        expect(first).toStrictEqual([[null, "OK"]]);
        expect(second).toStrictEqual([[null, null]]);
        expect(released).toStrictEqual([[null, 1]]);
        expect((yield* test.getStore).has("digest-key")).toBe(false);
      })(),
    ),
  );

  it.effect("supports pipelined list and publish operations", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.pipelineList")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const results = yield* runRedisConnectionCommand(() =>
          redis.getConnection
            .pipeline()
            .lpush("events", "one")
            .lpush("events", "two")
            .lrange("events", 0, -1)
            .publish("notifications", "payload")
            .exec(),
        );

        expect(results).toStrictEqual([
          [null, 1],
          [null, 2],
          [null, ["two", "one"]],
          [null, 0],
        ]);
        expect(yield* test.getLists).toStrictEqual(new Map([["events", ["two", "one"]]]));
        expect(yield* test.getPublished).toStrictEqual([
          { channel: "notifications", message: "payload" },
        ]);
      })(),
    ),
  );

  it.effect("records direct and MULTI expire TTL seconds", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.expire")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;

        const direct = yield* runRedisConnectionCommand(() =>
          redis.getConnection.expire("direct-key", 30),
        );
        yield* runRedisConnectionCommand(() =>
          redis.getConnection.multi().expire("multi-key", 60).exec(),
        );

        expect(direct).toBe(1);
        expect(yield* test.getExpirations).toStrictEqual(
          new Map([
            ["direct-key", 30],
            ["multi-key", 60],
          ]),
        );
      })(),
    ),
  );

  it.effect("supports set deduplication and counted atomic pops", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.setPop")(function* () {
        const redis = yield* RedisClientService;
        const test = yield* RedisTest;
        const connection = redis.getConnection;

        expect(
          yield* runRedisConnectionCommand(() => connection.sadd("pending", "one", "two")),
        ).toBe(2);
        expect(
          yield* runRedisConnectionCommand(() => connection.sadd("pending", "two", "three")),
        ).toBe(1);
        expect(yield* runRedisConnectionCommand(() => connection.spop("pending", 2))).toStrictEqual(
          ["one", "two"],
        );
        expect(
          yield* runRedisConnectionCommand(() => connection.smembers("pending")),
        ).toStrictEqual(["three"]);
        expect(yield* test.getSets).toStrictEqual(new Map([["pending", new Set(["three"])]]));
      })(),
    ),
  );

  it.effect("fails loudly for unsupported Redis commands", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.unsupportedCommand")(function* () {
        const redis = yield* RedisClientService;

        const error = yield* runRedisConnectionCommand(() => redis.getConnection.flushall()).pipe(
          Effect.flip,
        );

        expect(error.message).toContain("Unsupported Redis command in test fixture: flushall");
      })(),
    ),
  );

  it.effect("zremrangebyscore returns the actual removed count", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.sortedSetRemoval")(function* () {
        const redis = yield* RedisClientService;
        const connection = redis.getConnection;

        yield* runRedisConnectionCommand(() => connection.zadd("scores", 1, "one"));
        yield* runRedisConnectionCommand(() => connection.zadd("scores", 2, "two"));
        yield* runRedisConnectionCommand(() => connection.zadd("scores", 3, "three"));
        const removed = yield* runRedisConnectionCommand(() =>
          connection.zremrangebyscore("scores", "-inf", 2),
        );
        const remaining = yield* runRedisConnectionCommand(() =>
          connection.zrange("scores", 0, -1),
        );

        expect(removed).toBe(2);
        expect(remaining).toStrictEqual(["three"]);
      })(),
    ),
  );

  it.effect("zrange honors Redis-style inclusive indexes", () =>
    redisFixtureTest(
      Effect.fn("redis.fixture.test.sortedSetRange")(function* () {
        const redis = yield* RedisClientService;
        const connection = redis.getConnection;

        yield* runRedisConnectionCommand(() => connection.zadd("scores", 1, "one"));
        yield* runRedisConnectionCommand(() => connection.zadd("scores", 2, "two"));
        yield* runRedisConnectionCommand(() => connection.zadd("scores", 3, "three"));
        yield* runRedisConnectionCommand(() => connection.zadd("scores", 4, "four"));
        const middle = yield* runRedisConnectionCommand(() => connection.zrange("scores", 1, 2));
        const throughEnd = yield* runRedisConnectionCommand(() =>
          connection.zrange("scores", 2, -1),
        );

        expect(middle).toStrictEqual(["two", "three"]);
        expect(throughEnd).toStrictEqual(["three", "four"]);
      })(),
    ),
  );
});
