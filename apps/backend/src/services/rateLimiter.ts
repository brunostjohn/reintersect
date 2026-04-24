import type { ConfigError } from "effect/ConfigError";
import { RateLimiterStore } from "@effect/experimental/RateLimiter";
import * as RedisRateLimiter from "@effect/experimental/RateLimiter/Redis";
import { Config, Effect, Layer, Redacted } from "effect";

export const RateLimiterRedisLayer: Layer.Layer<RateLimiterStore, ConfigError> = Layer.scoped(
  RateLimiterStore,
  Effect.gen(function* () {
    const redisUrl = yield* Config.redacted("REDIS_URL");
    const url = new URL(Redacted.value(redisUrl));
    return yield* RedisRateLimiter.make({
      host: url.hostname,
      port: Number(url.port) || 6379,
      password: url.password || undefined,
      username: url.username || undefined,
      prefix: "ratelimiter:",
    });
  }),
);
