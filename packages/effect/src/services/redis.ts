import type { Redis as RedisType } from "ioredis";
import { Config, Duration, Effect, Option, Queue, Redacted, Stream } from "effect";
import {
  RedisDeleteCause,
  RedisError,
  RedisGetCause,
  RedisHasCause,
  RedisPingCause,
  RedisPublishCause,
  RedisSetCause,
  RedisSubscribeCause,
} from "@/errors";
import { isBunRuntime } from "@/utils/isBunRuntime";

// stupid fucking otel
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;

interface RedisSetOptions {
  expire?: Duration.Duration;
  get?: boolean;
}

export class RedisClientService extends Effect.Service<RedisClientService>()(
  "@reintersect/backend/redis/RedisClientService",
  {
    effect: Effect.gen(function* () {
      const backendRedis = yield* Config.redacted("REDIS_URL");

      const redis = yield* Effect.sync(
        () =>
          new Redis(Redacted.value(backendRedis), {
            showFriendlyErrorStack: true,
            maxRetriesPerRequest: null,
          }),
      );

      const { bunRedis, BunRedisClient } = isBunRuntime()
        ? yield* Effect.gen(function* () {
            const BunRedisClient = yield* Effect.promise(() => import("bun")).pipe(
              Effect.map(({ RedisClient: BunRedisClient }) => BunRedisClient),
            );

            const client = yield* Effect.sync(
              () => new BunRedisClient(Redacted.value(backendRedis)),
            );

            return { bunRedis: client, BunRedisClient };
          })
        : yield* Effect.succeed({ bunRedis: redis, BunRedisClient: undefined });

      yield* Effect.addFinalizer(() => {
        const closeIoRedis = Effect.tryPromise({
          try: async () => await redis.quit(),
          catch: () => void 0,
        }).pipe(Effect.ignore);

        const closeBunRedis = BunRedisClient
          ? Effect.try({
              try: () => (bunRedis as unknown as { close: () => void }).close(),
              catch: () => void 0,
            }).pipe(Effect.ignore)
          : Effect.void;

        return Effect.all([closeIoRedis, closeBunRedis], { concurrency: "unbounded" }).pipe(
          Effect.asVoid,
        );
      });

      return {
        getBunConnection: bunRedis,
        getConnection: redis,
        has: Effect.fn("redis.has")(function* (key: string) {
          const val = yield* Effect.tryPromise({
            try: async () => await (BunRedisClient ? bunRedis : redis).exists(key),
            catch: (error) =>
              new RedisError({
                cause: new RedisHasCause({
                  originalError: Option.some(error),
                  message: "Failed to check if key exists",
                }),
              }),
          });

          if (typeof val === "boolean") {
            return val;
          }

          return val > 0;
        }),
        get: Effect.fn("redis.get")(function* (key: string) {
          return yield* Effect.tryPromise({
            try: async () => await bunRedis.get(key),
            catch: (error) =>
              new RedisError({
                cause: new RedisGetCause({
                  originalError: Option.some(error),
                  message: "Failed to get value",
                }),
              }),
          });
        }),
        // eslint-disable-next-line require-yield
        subscribe: Effect.fn("redis.subscribe")(function* <
          A extends string | Buffer<ArrayBufferLike>,
        >(channel: string) {
          const createSubRedis = () =>
            Effect.acquireRelease(
              Effect.gen(function* () {
                const subRedis = yield* Effect.sync(() => redis.duplicate());

                yield* Effect.tryPromise({
                  try: async () => await subRedis.subscribe(channel),
                  catch: (error) =>
                    new RedisError({
                      cause: new RedisSubscribeCause({
                        originalError: Option.some(error),
                        message: "Failed to unsubscribe from channel",
                      }),
                    }),
                });
                return subRedis;
              }).pipe(Effect.withSpan("redis.subscribe.createSubRedis")),
              (subRedis) =>
                Effect.gen(function* () {
                  yield* Effect.logDebug(`Unsubscribing from channel: ${channel}`, { channel });

                  yield* Effect.tryPromise({
                    try: async () => await subRedis.unsubscribe(channel),
                    catch: (error) =>
                      new RedisError({
                        cause: new RedisSubscribeCause({
                          originalError: Option.some(error),
                          message: "Failed to subscribe to channel",
                        }),
                      }),
                  });

                  yield* Effect.tryPromise({
                    try: async () => await subRedis.quit(),
                    catch: (error) =>
                      new RedisError({
                        cause: new RedisSubscribeCause({
                          originalError: Option.some(error),
                          message: "Failed to subscribe to channel",
                        }),
                      }),
                  });
                }).pipe(
                  Effect.withSpan("redis.subscribe.cleanupSubRedis"),
                  Effect.catchAll((e) =>
                    Effect.logError("Failed to clean up subscription", { cause: e }),
                  ),
                ),
            );

          return {
            publish: Effect.fn("redis.publish")(function* (message: A) {
              return yield* Effect.tryPromise({
                try: async () => await bunRedis.publish(channel, message as unknown as string),
                catch: (error) =>
                  new RedisError({
                    cause: new RedisPublishCause({
                      originalError: Option.some(error),
                      message: "Failed to publish message",
                    }),
                  }),
              });
            }),
            publishAll: Effect.fn("redis.publishAll")(function* (messages: Iterable<A>) {
              for (const message of messages) {
                yield* Effect.tryPromise({
                  try: async () => await bunRedis.publish(channel, message as unknown as string),
                  catch: (error) =>
                    new RedisError({
                      cause: new RedisPublishCause({
                        originalError: Option.some(error),
                        message: "Failed to publish message",
                      }),
                    }),
                });
              }

              return true;
            }),
            subscribe: Effect.gen(function* () {
              const subRedis = yield* createSubRedis();
              const queue = yield* Queue.unbounded<A>();

              const stream = Stream.async<A, RedisError>((emit) => {
                subRedis.on("message", async (channelRedis, message) => {
                  if (channelRedis !== channel) return;
                  await emit.single(message);
                });

                subRedis.on("error", async (error) => {
                  await emit.fail(
                    new RedisError({
                      cause: new RedisSubscribeCause({
                        originalError: Option.some(error),
                        message: "Failed to subscribe to channel",
                      }),
                    }),
                  );
                });
              });

              yield* Stream.runForEach(stream, (message) =>
                Effect.sync(() => Queue.unsafeOffer(queue, message)).pipe(
                  Effect.withSpan("redis.subscribe.runForEach"),
                  Effect.tap(() =>
                    Effect.logDebug(`Offered message to queue: ${message}`, { message }),
                  ),
                ),
              ).pipe(Effect.forkScoped);

              return queue;
            }),
          };
        }),
        set: Effect.fn("redis.set")(function* (
          key: string,
          value: string | object,
          options?: RedisSetOptions,
        ) {
          const { expire, get } = options ?? {};

          return yield* Effect.tryPromise({
            try: async () => {
              const valueResolved = typeof value === "object" ? JSON.stringify(value) : value;

              if (BunRedisClient && expire && redis instanceof BunRedisClient) {
                await redis.set(key, valueResolved, "EX", Duration.toSeconds(expire));
                return get ? await redis.get(key) : true;
              }

              if (!BunRedisClient && expire && redis instanceof Redis) {
                await bunRedis.set(key, valueResolved, "EX", Duration.toSeconds(expire));
                return get ? await bunRedis.get(key) : true;
              }

              if (BunRedisClient && !expire && redis instanceof BunRedisClient) {
                await redis.set(key, valueResolved);
                return get ? await redis.get(key) : true;
              }

              if (!(BunRedisClient || expire) && redis instanceof Redis) {
                await redis.set(key, valueResolved);
                return get ? await redis.get(key) : true;
              }

              await redis.set(key, valueResolved);
              return get ? await redis.get(key) : true;
            },
            catch: (error) =>
              new RedisError({
                cause: new RedisSetCause({
                  originalError: Option.some(error),
                  message: "Failed to set value",
                }),
              }),
          });
        }),
        delete: Effect.fn("redis.delete")(function* (key: string) {
          return yield* Effect.tryPromise({
            try: async () => await bunRedis.del(key),
            catch: (error) =>
              new RedisError({
                cause: new RedisDeleteCause({
                  originalError: Option.some(error),
                  message: "Failed to delete value",
                }),
              }),
          });
        }),
        ping: Effect.gen(function* () {
          return yield* Effect.tryPromise({
            try: async () => await Promise.all([bunRedis.ping(), redis.ping()]),
            catch: (error) =>
              new RedisError({
                cause: new RedisPingCause({
                  originalError: Option.some(error),
                  message: "Failed to ping Redis",
                }),
              }),
          });
        }).pipe(Effect.withSpan("redis.ping")),
      };
    }),
  },
) {}
