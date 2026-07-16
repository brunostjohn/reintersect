import type { Scope } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Queue } from "effect";
import { RedisClientService } from "@/services/redis";
import { RedisTest, RedisTestLayer } from "./redis";

interface RedisMulti {
  exec: () => Promise<ReadonlyArray<readonly [null, number]>>;
  expire: (key: string, seconds: number) => RedisMulti;
  publish: (channel: string, message: string) => RedisMulti;
}

interface RedisConnection {
  expire: (key: string, seconds: number) => Promise<number>;
  multi: () => RedisMulti;
  pipeline: () => RedisPipeline;
  zadd: (key: string, score: number, member: string) => Promise<number>;
  zrange: (key: string, start: number, stop: number) => Promise<string[]>;
  zremrangebyscore: (key: string, min: string | number, max: string | number) => Promise<number>;
}

interface RedisPipeline {
  del: (key: string) => RedisPipeline;
  exec: () => Promise<ReadonlyArray<readonly [Error | null, unknown]>>;
  lpush: (key: string, ...values: string[]) => RedisPipeline;
  lrange: (key: string, start: number, stop: number) => RedisPipeline;
  publish: (channel: string, message: string) => RedisPipeline;
  set: (key: string, value: string | number, mode?: string) => RedisPipeline;
}

const redisFixtureTest = <A, E>(
  effect: Effect.Effect<A, E, RedisClientService | RedisTest | Scope.Scope>,
) => effect.pipe(Effect.provide(RedisTestLayer), Effect.scoped);

describe("RedisTestLayer pub/sub", () => {
  it.effect("direct publish delivers to a subscriber queue and records the message", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const { publish, subscribe } = yield* redis.subscribe<string>("activity");
        const queue = yield* subscribe;

        const delivered = yield* publish("payload");
        const received = yield* Queue.take(queue);

        expect(delivered).toBe(1);
        expect(received).toBe("payload");
        expect(yield* redisTest.getPublished).toStrictEqual([
          { channel: "activity", message: "payload" },
        ]);
      })(),
    ),
  );

  it.effect("MULTI publish delivers after exec", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const { subscribe } = yield* redis.subscribe<string>("activity");
        const queue = yield* subscribe;
        const connection = redis.getConnection as RedisConnection;

        yield* Effect.promise(() => connection.multi().publish("activity", "queued").exec());
        const received = yield* Queue.take(queue);

        expect(received).toBe("queued");
        expect(yield* redisTest.getPublished).toStrictEqual([
          { channel: "activity", message: "queued" },
        ]);
      })(),
    ),
  );

  it.effect("publishAll records and delivers every message", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const { publishAll, subscribe } = yield* redis.subscribe<string>("activity");
        const queue = yield* subscribe;

        const published = yield* publishAll(["one", "two"]);
        const first = yield* Queue.take(queue);
        const second = yield* Queue.take(queue);

        expect(published).toBe(true);
        expect([first, second]).toStrictEqual(["one", "two"]);
        expect(yield* redisTest.getPublished).toStrictEqual([
          { channel: "activity", message: "one" },
          { channel: "activity", message: "two" },
        ]);
      })(),
    ),
  );
});

describe("RedisTestLayer raw connection", () => {
  it.effect("supports pipelined SET NX claims and DEL releases", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const connection = redis.getConnection as RedisConnection;

        const firstClaim = yield* Effect.promise(() =>
          connection.pipeline().set("digest-key", "first", "NX").exec(),
        );
        const secondClaim = yield* Effect.promise(() =>
          connection.pipeline().set("digest-key", "second", "NX").exec(),
        );
        const release = yield* Effect.promise(() => connection.pipeline().del("digest-key").exec());

        expect(firstClaim).toStrictEqual([[null, "OK"]]);
        expect(secondClaim).toStrictEqual([[null, null]]);
        expect(release).toStrictEqual([[null, 1]]);
        expect((yield* redisTest.getStore).has("digest-key")).toBe(false);
      })(),
    ),
  );

  it.effect("supports pipelined list and publish operations", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const connection = redis.getConnection as RedisConnection;

        const pipeline = connection.pipeline();
        pipeline.lpush("events", "one");
        pipeline.lpush("events", "two");
        pipeline.lrange("events", 0, -1);
        pipeline.publish("notifications", "payload");
        const results = yield* Effect.promise(() => pipeline.exec());

        expect(results).toStrictEqual([
          [null, 1],
          [null, 2],
          [null, ["two", "one"]],
          [null, 0],
        ]);
        expect(yield* redisTest.getLists).toStrictEqual(new Map([["events", ["two", "one"]]]));
        expect(yield* redisTest.getPublished).toStrictEqual([
          { channel: "notifications", message: "payload" },
        ]);
      })(),
    ),
  );

  it.effect("records direct and MULTI expire TTL seconds", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const redisTest = yield* RedisTest;
        const connection = redis.getConnection as RedisConnection;

        const directResult = yield* Effect.promise(() => connection.expire("direct-key", 30));
        yield* Effect.promise(() => connection.multi().expire("multi-key", 60).exec());

        expect(directResult).toBe(1);
        expect(yield* redisTest.getExpirations).toStrictEqual(
          new Map([
            ["direct-key", 30],
            ["multi-key", 60],
          ]),
        );
      })(),
    ),
  );

  it.effect("fails loudly for unsupported Redis commands", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const connection = redis.getConnection as unknown as Record<string, () => Promise<unknown>>;

        const result = yield* Effect.tryPromise({
          try: () => connection.flushall(),
          catch: (error) => error,
        }).pipe(Effect.exit);

        expect(Exit.isFailure(result)).toBe(true);
        if (Exit.isFailure(result)) {
          expect(result.cause.toString()).toContain(
            "Unsupported Redis command in test fixture: flushall",
          );
        }
      })(),
    ),
  );

  it.effect("zremrangebyscore returns the actual removed count", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const connection = redis.getConnection as RedisConnection;

        yield* Effect.promise(() => connection.zadd("scores", 1, "one"));
        yield* Effect.promise(() => connection.zadd("scores", 2, "two"));
        yield* Effect.promise(() => connection.zadd("scores", 3, "three"));

        const removed = yield* Effect.promise(() =>
          connection.zremrangebyscore("scores", "-inf", 2),
        );
        const remaining = yield* Effect.promise(() => connection.zrange("scores", 0, -1));

        expect(removed).toBe(2);
        expect(remaining).toStrictEqual(["three"]);
      })(),
    ),
  );

  it.effect("zrange honors Redis-style inclusive start and stop indexes", () =>
    redisFixtureTest(
      Effect.fn(function* () {
        const redis = yield* RedisClientService;
        const connection = redis.getConnection as RedisConnection;

        yield* Effect.promise(() => connection.zadd("scores", 1, "one"));
        yield* Effect.promise(() => connection.zadd("scores", 2, "two"));
        yield* Effect.promise(() => connection.zadd("scores", 3, "three"));
        yield* Effect.promise(() => connection.zadd("scores", 4, "four"));

        const middle = yield* Effect.promise(() => connection.zrange("scores", 1, 2));
        const throughEnd = yield* Effect.promise(() => connection.zrange("scores", 2, -1));

        expect(middle).toStrictEqual(["two", "three"]);
        expect(throughEnd).toStrictEqual(["three", "four"]);
      })(),
    ),
  );
});
