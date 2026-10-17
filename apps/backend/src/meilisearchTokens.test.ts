import { describe, expect, it } from "@effect/vitest";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { meilisearchTokenKey, RedisClientService } from "@reintersect/effect/services";
import { RedisTestLayer, runRedisCommand } from "@reintersect/effect/test/redis";
import { captureException } from "@sentry/bun";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { invalidateMeilisearchTokens } from "#meilisearchTokens";

vi.mock("@sentry/bun", () => ({ captureException: vi.fn() }));

const redisFailure = new RedisError({
  cause: new RedisGenericCause({ message: "Redis is unavailable" }),
});

const FailingRedisLayer = Layer.effect(
  RedisClientService,
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    return {
      ...redis,
      unlink: () => Effect.fail(redisFailure),
    };
  }),
).pipe(Layer.provide(RedisTestLayer));

describe("invalidateMeilisearchTokens", () => {
  it.effect("evicts each named member's cached token and keeps everyone else's", () =>
    Effect.gen(function* () {
      const keys = Array.map(["member-one", "member-two", "member-three"], meilisearchTokenKey);

      yield* runRedisCommand((redis) =>
        redis.mset(...Array.flatMap(keys, (key) => [key, "cached-token"])),
      );
      yield* invalidateMeilisearchTokens(["member-one", "member-two", "member-one"]);

      const cached = yield* runRedisCommand((redis) => redis.mget(...keys));

      expect(cached).toEqual([null, null, "cached-token"]);
    }).pipe(Effect.provide(RedisTestLayer)),
  );

  it.effect("reports Redis failures without failing the membership workflow", () =>
    Effect.gen(function* () {
      yield* invalidateMeilisearchTokens(["member-one", "member-two", "member-one"]);

      expect(captureException).toHaveBeenCalledWith(redisFailure, {
        extra: { tokenCount: 2 },
        tags: { operation: "meilisearch-token-invalidation" },
      });
    }).pipe(Effect.provide(FailingRedisLayer)),
  );
});
