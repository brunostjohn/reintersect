import type { RedisError } from "@/errors/redis";
import { Context, Duration, Effect, Layer, Queue } from "effect";
import { RedisClientService } from "@/services";

interface StoredValue {
  value: string;
  expireAt?: number;
}

export class RedisTest extends Context.Tag("@reintersect/effect/testFixtures/redis")<
  RedisTest,
  {
    getStore: Effect.Effect<Map<string, StoredValue>>;
  }
>() {}

const RedisTestLive = Layer.effect(
  RedisTest,
  Effect.sync(() => {
    const store = new Map<string, StoredValue>();

    return {
      getStore: Effect.succeed(store),
    };
  }),
);

const noopConnection = new Proxy({}, { get: () => () => Promise.resolve(null) });

const RedisTestService = Layer.effect(
  RedisClientService,
  Effect.gen(function* () {
    const redis = yield* RedisTest;

    const has = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const entry = store.get(key);
        if (!entry) return false;
        if (entry.expireAt && Date.now() > entry.expireAt) {
          store.delete(key);
          return false;
        }
        return true;
      }) as Effect.Effect<boolean, RedisError>;

    const get = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const entry = store.get(key);
        if (!entry) return null;
        if (entry.expireAt && Date.now() > entry.expireAt) {
          store.delete(key);
          return null;
        }
        return entry.value;
      }) as Effect.Effect<string | null, RedisError>;

    const set = (
      key: string,
      value: string | object,
      options?: { expire?: Duration.Duration; get?: boolean },
    ) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        const serialized = typeof value === "object" ? JSON.stringify(value) : value;
        const expireAt = options?.expire
          ? Date.now() + Duration.toMillis(options.expire)
          : undefined;
        store.set(key, { value: serialized, expireAt });
        if (options?.get) return serialized;
        return true as const;
      }) as Effect.Effect<string | true | null, RedisError>;

    const del = (key: string) =>
      Effect.gen(function* () {
        const store = yield* redis.getStore;
        return store.delete(key) ? 1 : 0;
      }) as Effect.Effect<number, RedisError>;

    const subscribe = <A extends string | Buffer<ArrayBufferLike>>(_channel: string) =>
      Effect.succeed({
        publish: (_message: A) => Effect.succeed(0) as Effect.Effect<number, RedisError>,
        publishAll: (_messages: Iterable<A>) =>
          Effect.succeed(true as boolean) as Effect.Effect<boolean, RedisError>,
        subscribe: Queue.unbounded<A>() as Effect.Effect<Queue.Queue<A>, RedisError>,
      });

    return {
      _tag: "@reintersect/backend/redis/RedisClientService" as const,
      getBunConnection: noopConnection as any,
      getConnection: noopConnection as any,
      has,
      get,
      set,
      delete: del,
      subscribe,
      ping: Effect.succeed(["PONG", "PONG"] as const) as Effect.Effect<
        ["PONG", "PONG"],
        RedisError
      >,
    };
  }),
);

export const RedisTestLayer = Layer.mergeAll(
  RedisTestLive,
  RedisTestService.pipe(Layer.provide(RedisTestLive)),
);
