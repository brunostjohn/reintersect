import { RateLimiter } from "@effect/experimental";
import { RateLimiterStore } from "@effect/experimental/RateLimiter";
import * as RedisRateLimiter from "@effect/experimental/RateLimiter/Redis";
import { Config, Effect, Layer, Redacted } from "effect";
import { IntegrationBlocksLayer } from "#apps/live";

const RATE_LIMITER_PREFIX = "ratelimiter:";

const RateLimiterStoreLive = Layer.scoped(
  RateLimiterStore,
  Effect.gen(function* () {
    const redisUrl = yield* Config.redacted("REDIS_URL");

    const url = new URL(Redacted.value(redisUrl));

    return yield* RedisRateLimiter.make({
      host: url.hostname,
      port: Number(url.port) || 6379,
      password: url.password || undefined,
      username: url.username || undefined,
      prefix: RATE_LIMITER_PREFIX,
    });
  }),
);

export const IntegrationBlocksAgentLive = Layer.mergeAll(
  IntegrationBlocksLayer,
  RateLimiter.layer.pipe(Layer.provide(RateLimiterStoreLive)),
);
