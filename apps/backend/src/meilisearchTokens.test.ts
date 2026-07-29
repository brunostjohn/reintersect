import { describe, expect, it } from "@effect/vitest";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { RedisTestLayer } from "@reintersect/effect/test";
import { captureException } from "@sentry/bun";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { invalidateMeilisearchTokens } from "@/meilisearchTokens";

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
  it.effect("reports Redis failures without failing the membership workflow", () =>
    Effect.gen(function* () {
      yield* invalidateMeilisearchTokens(["member-one", "member-two"]);

      expect(captureException).toHaveBeenCalledWith(redisFailure, {
        extra: { tokenCount: 2 },
        tags: { operation: "meilisearch-token-invalidation" },
      });
    }).pipe(Effect.provide(FailingRedisLayer)),
  );
});
