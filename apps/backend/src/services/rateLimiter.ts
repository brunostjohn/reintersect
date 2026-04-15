import { RateLimiterStore, RateLimitStoreError } from "@effect/experimental/RateLimiter";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Layer, Option, Schema } from "effect";

const TokenBucketSchema = Schema.mutable(
  Schema.Struct({
    tokens: Schema.Number,
    lastRefill: Schema.Number,
  }),
);

const TokenBucketSchemaJson = Schema.parseJson(TokenBucketSchema);

const FixedWindowSchema = Schema.mutable(
  Schema.Struct({
    count: Schema.Number,
    expiresAt: Schema.Number,
  }),
);

const FixedWindowSchemaJson = Schema.parseJson(FixedWindowSchema);

export const layerStoreRedis: Layer.Layer<RateLimiterStore, never, RedisClientService> =
  Layer.effect(
    RateLimiterStore,
    Effect.gen(function* () {
      const redisClient = yield* RedisClientService;

      return RateLimiterStore.of({
        fixedWindow: (options) =>
          Effect.gen(function* () {
            const key = `ratelimits::{fixedwindow}::${options.key}`;
            const refillRateMillis = Duration.toMillis(options.refillRate);
            const now = Date.now();

            const counter = yield* redisClient.get(key).pipe(
              Effect.mapError(
                (error) =>
                  new RateLimitStoreError({
                    message: "Failed to get counter",
                    cause: error.message,
                  }),
              ),
              Effect.map(Option.fromNullable),
              Effect.map(Option.map((string) => Schema.decodeSync(FixedWindowSchemaJson)(string))),
              Effect.map(
                Option.map((counter) => {
                  if (counter.expiresAt <= now) {
                    return { count: 0, expiresAt: now };
                  }
                  return counter;
                }),
              ),
              Effect.map(Option.getOrElse(() => ({ count: 0, expiresAt: now }))),
            );

            if (options.limit && counter.count + options.tokens > options.limit) {
              return [counter.count + options.tokens, counter.expiresAt - now] as const;
            }
            counter.count += options.tokens;
            counter.expiresAt += refillRateMillis * options.tokens;

            const secondsToFullRefill = Math.ceil(
              Duration.toSeconds(Duration.millis(counter.expiresAt - now)),
            );
            yield* redisClient
              .set(key, JSON.stringify(counter), {
                expire: Duration.seconds(secondsToFullRefill),
              })
              .pipe(
                Effect.mapError(
                  (error) =>
                    new RateLimitStoreError({
                      message: "Failed to set counter",
                      cause: error.message,
                    }),
                ),
              );
            return [counter.count, counter.expiresAt - now] as const;
          }),
        tokenBucket: (options) =>
          Effect.gen(function* () {
            const key = `ratelimits::{tokenbucket}::${options.key}`;

            const refillRateMillis = Duration.toMillis(options.refillRate);
            const now = Date.now();

            const bucket = yield* redisClient.get(key).pipe(
              Effect.mapError(
                (error) =>
                  new RateLimitStoreError({
                    message: "Failed to get bucket",
                    cause: error.message,
                  }),
              ),
              Effect.map(Option.fromNullable),
              Effect.map(Option.map((string) => Schema.decodeSync(TokenBucketSchemaJson)(string))),
              Effect.map(Option.getOrElse(() => ({ tokens: options.limit, lastRefill: now }))),
            );

            const elapsed = now - bucket.lastRefill;
            const tokensToAdd = Math.floor(elapsed / refillRateMillis);
            if (tokensToAdd > 0) {
              bucket.tokens = Math.min(options.limit, bucket.tokens + tokensToAdd);
              bucket.lastRefill += tokensToAdd * refillRateMillis;
            }

            const newTokenCount = bucket.tokens - options.tokens;
            if (options.allowOverflow || newTokenCount >= 0) {
              bucket.tokens = newTokenCount;
            }

            const msToFullRefill = (options.limit - bucket.tokens) * refillRateMillis;
            const secondsToFullRefill = Math.ceil(
              Duration.toSeconds(Duration.millis(msToFullRefill)),
            );
            yield* redisClient
              .set(key, JSON.stringify(bucket), { expire: Duration.seconds(secondsToFullRefill) })
              .pipe(
                Effect.tapError(Effect.logError),
                Effect.mapError(
                  (error) =>
                    new RateLimitStoreError({
                      message: "Failed to set bucket",
                      cause: error.message,
                    }),
                ),
              );
            return newTokenCount;
          }),
      });
    }),
  );
