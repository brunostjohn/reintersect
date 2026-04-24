import { RateLimiter } from "@effect/experimental";
// @ts-expect-error: vitest exists at runtime
import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Layer } from "effect";

const TestLayer = RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory));

describe("RateLimiter", () => {
  it.effect(
    "should allow consumption within the limit",
    Effect.fn(function* () {
      const limiter = yield* RateLimiter.RateLimiter;
      const result = yield* limiter.consume({
        key: "test::allow",
        limit: 100,
        window: Duration.minutes(1),
        tokens: 50,
        algorithm: "token-bucket",
        onExceeded: "fail",
      });

      expect(result.remaining).toBeGreaterThanOrEqual(0);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "should fail when token-bucket limit is exceeded",
    Effect.fn(function* () {
      const limiter = yield* RateLimiter.RateLimiter;

      yield* limiter.consume({
        key: "test::exceed-tb",
        limit: 100,
        window: Duration.minutes(1),
        tokens: 100,
        algorithm: "token-bucket",
        onExceeded: "fail",
      });

      const result = yield* limiter
        .consume({
          key: "test::exceed-tb",
          limit: 100,
          window: Duration.minutes(1),
          tokens: 1,
          algorithm: "token-bucket",
          onExceeded: "fail",
        })
        .pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
      expect(result).toSatisfy(Exit.isExit);
      if (Exit.isFailure(result)) {
        const error = result.cause;
        expect(error._tag).toBe("Fail");
      }
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "should fail when fixed-window limit is exceeded",
    Effect.fn(function* () {
      const limiter = yield* RateLimiter.RateLimiter;

      yield* limiter.consume({
        key: "test::exceed-fw",
        limit: 10,
        window: Duration.minutes(1),
        tokens: 10,
        algorithm: "fixed-window",
        onExceeded: "fail",
      });

      const result = yield* limiter
        .consume({
          key: "test::exceed-fw",
          limit: 10,
          window: Duration.minutes(1),
          tokens: 1,
          algorithm: "fixed-window",
          onExceeded: "fail",
        })
        .pipe(Effect.exit);

      expect(Exit.isFailure(result)).toBe(true);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    "should track separate keys independently",
    Effect.fn(function* () {
      const limiter = yield* RateLimiter.RateLimiter;

      yield* limiter.consume({
        key: "test::user-a",
        limit: 10,
        window: Duration.minutes(1),
        tokens: 10,
        algorithm: "token-bucket",
        onExceeded: "fail",
      });

      const result = yield* limiter
        .consume({
          key: "test::user-b",
          limit: 10,
          window: Duration.minutes(1),
          tokens: 5,
          algorithm: "token-bucket",
          onExceeded: "fail",
        })
        .pipe(Effect.exit);

      expect(Exit.isSuccess(result)).toBe(true);
    }, Effect.provide(TestLayer)),
  );
});
