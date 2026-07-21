import { describe, expect, it } from "@effect/vitest";
import { Cause, Duration, Effect, Fiber, Ref, Schema, TestClock } from "effect";
import { withExternalServiceResilience } from "./externalServiceResilience";

class PermanentExternalError extends Schema.TaggedError<PermanentExternalError>()(
  "PermanentExternalError",
  { message: Schema.String },
) {}

class RetryableExternalError extends Schema.TaggedError<RetryableExternalError>()(
  "RetryableExternalError",
  { message: Schema.String, retryable: Schema.Literal(true) },
) {}

const withTestResilience = withExternalServiceResilience("External request failed", {
  operation: "test",
});

describe("withExternalServiceResilience", () => {
  it.effect("does not retry failures without an explicit retryable marker", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const error = yield* Ref.update(attempts, (count) => count + 1).pipe(
        Effect.andThen(Effect.fail(new PermanentExternalError({ message: "Permanent failure" }))),
        withTestResilience,
        Effect.flip,
      );

      expect(error._tag).toBe("PermanentExternalError");
      expect(yield* Ref.get(attempts)).toBe(1);
    }),
  );

  it.effect("bounds explicitly retryable failures at three total attempts", () =>
    Effect.gen(function* () {
      const attempts = yield* Ref.make(0);
      const fiber = yield* Ref.update(attempts, (count) => count + 1).pipe(
        Effect.andThen(
          Effect.fail(
            new RetryableExternalError({
              message: "Transient failure",
              retryable: true,
            }),
          ),
        ),
        withTestResilience,
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.seconds(5));
      const error = yield* Fiber.join(fiber).pipe(Effect.flip);

      expect(error._tag).toBe("RetryableExternalError");
      expect(yield* Ref.get(attempts)).toBe(3);
    }),
  );

  it.effect("bounds the total operation duration", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.never.pipe(withTestResilience, Effect.fork);

      yield* TestClock.adjust(Duration.seconds(20));
      const error = yield* Fiber.join(fiber).pipe(Effect.flip);

      expect(error._tag).toBe("TimeoutException");
    }),
  );

  it.effect("preserves interruption", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.never.pipe(withTestResilience, Effect.fork);
      const exit = yield* Fiber.interrupt(fiber);

      expect(exit._tag).toBe("Failure");
      expect(exit._tag === "Failure" && Cause.isInterruptedOnly(exit.cause)).toBe(true);
    }),
  );
});
