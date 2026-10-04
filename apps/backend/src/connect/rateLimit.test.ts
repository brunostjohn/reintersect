import { RateLimiter } from "@effect/experimental";
import { HttpApiError } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { RateLimitError } from "@reintersect/effect/errors";
import { Duration, Effect, Exit, Layer } from "effect";
import { consumeConnectBudget } from "./rateLimit";

const BUDGET = { key: "connect::test", limit: 1, window: Duration.minutes(1) };

const storeDown = new RateLimiter.RateLimitStoreError({ message: "The limiter store is down" });

const MemoryLimiterLayer = RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory));

const FailingLimiterLayer = RateLimiter.layer.pipe(
  Layer.provide(
    Layer.succeed(
      RateLimiter.RateLimiterStore,
      RateLimiter.RateLimiterStore.of({
        fixedWindow: () => Effect.fail(storeDown),
        tokenBucket: () => Effect.fail(storeDown),
      }),
    ),
  ),
);

describe("consumeConnectBudget", () => {
  it.effect("fails with a rate limit error once the budget is spent", () =>
    Effect.gen(function* () {
      yield* consumeConnectBudget(BUDGET);

      expect(yield* Effect.exit(consumeConnectBudget(BUDGET))).toStrictEqual(
        Exit.fail(new RateLimitError({ message: "Too many requests, try again shortly" })),
      );
    }).pipe(Effect.provide(MemoryLimiterLayer)),
  );

  it.effect("answers service unavailable when the limiter store fails", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(consumeConnectBudget(BUDGET))).toStrictEqual(
        Exit.fail(new HttpApiError.ServiceUnavailable()),
      );
    }).pipe(Effect.provide(FailingLimiterLayer)),
  );
});
