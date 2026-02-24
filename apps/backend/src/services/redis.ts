import type { Redis as RedisType } from "ioredis";
import { RedisClient as BunRedisClient } from "bun";
import { Config, Duration, Effect, Queue, Redacted, Stream } from "effect";
import { RedisError } from "@/errors";

// stupid fucking otel

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Redis = require("ioredis") as typeof RedisType;

interface RedisSetOptions {
  expire?: Duration.Duration;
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

      const bunRedis = yield* Effect.sync(() => new BunRedisClient(Redacted.value(backendRedis)));

      return {
        getBunConnection: bunRedis,
        getConnection: redis,
        get: Effect.fn("redis.get")(function* (key: string) {
          return yield* Effect.tryPromise({
            try: async () => await bunRedis.get(key),
            catch: (error) =>
              new RedisError({ message: "Failed to get value", originalError: error }),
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
                      message: "Failed to unsubscribe from channel",
                      originalError: error,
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
                        message: "Failed to subscribe to channel",
                        originalError: error,
                      }),
                  });

                  yield* Effect.tryPromise({
                    try: async () => await subRedis.quit(),
                    catch: (error) =>
                      new RedisError({
                        message: "Failed to subscribe to channel",
                        originalError: error,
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
                  new RedisError({ message: "Failed to publish message", originalError: error }),
              });
            }),
            publishAll: Effect.fn("redis.publishAll")(function* (messages: Iterable<A>) {
              for (const message of messages) {
                yield* Effect.tryPromise({
                  try: async () => await bunRedis.publish(channel, message as unknown as string),
                  catch: (error) =>
                    new RedisError({ message: "Failed to publish message", originalError: error }),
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
                      message: "Failed to subscribe to channel",
                      originalError: error,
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
          const { expire } = options ?? {};

          return yield* Effect.tryPromise({
            try: async () => {
              const valueResolved = typeof value === "object" ? JSON.stringify(value) : value;

              if (expire) {
                return await bunRedis.set(key, valueResolved, "EX", Duration.toSeconds(expire));
              }
              return await bunRedis.set(key, valueResolved);
            },
            catch: (error) =>
              new RedisError({ message: "Failed to set value", originalError: error }),
          });
        }),
        ping: Effect.gen(function* () {
          return yield* Effect.tryPromise({
            try: async () => await Promise.all([bunRedis.ping(), redis.ping()]),
            catch: (error) =>
              new RedisError({ message: "Failed to ping Redis", originalError: error }),
          });
        }).pipe(Effect.withSpan("redis.ping")),
      };
    }),
  },
) {}
