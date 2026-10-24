import type { JevFailure } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  TypeSafeOverloadedCause,
  TypeSafeRateLimitedCause,
  TypeSafeRequestError,
  TypeSafeUnauthorizedCause,
  TypeSafeUnavailableError,
} from "@reintersect/effect/errors";
import { Effect, Exit, Fiber, Option, Ref, TestClock } from "effect";
import { JEV_RETRY_LIMIT, jevRetry } from "./retry.ts";

const overloaded = new TypeSafeRequestError({
  message: "overloaded",
  cause: new TypeSafeOverloadedCause(),
});

const rateLimited = (retryAfterMs: number) =>
  new TypeSafeRequestError({
    message: "rate limited",
    cause: new TypeSafeRateLimitedCause({ retryAfterMs: Option.some(retryAfterMs) }),
  });

const callsOf = (
  calls: Ref.Ref<number>,
  answer: (call: number) => Effect.Effect<string, JevFailure>,
) =>
  Ref.updateAndGet(calls, (count) => count + 1).pipe(
    Effect.flatMap(answer),
    Effect.retry(jevRetry),
  );

describe("jevRetry", () => {
  it.effect("does not retry when TypeSafe isn't configured", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const exit = yield* callsOf(calls, () =>
        Effect.fail(new TypeSafeUnavailableError({ message: "not configured" })),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(calls)).toBe(1);
    }),
  );

  it.effect("does not retry a rejected key", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const exit = yield* callsOf(calls, () =>
        Effect.fail(
          new TypeSafeRequestError({
            message: "unauthorized",
            cause: new TypeSafeUnauthorizedCause(),
          }),
        ),
      ).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* Ref.get(calls)).toBe(1);
    }),
  );

  it.scoped("gives up on an overloaded Jev after the retry limit", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const fiber = yield* callsOf(calls, () => Effect.fail(overloaded)).pipe(
        Effect.exit,
        Effect.fork,
      );

      yield* TestClock.adjust("2 minutes");

      const exit = yield* Fiber.join(fiber);

      expect(exit).toEqual(Exit.fail(overloaded));
      expect(yield* Ref.get(calls)).toBe(JEV_RETRY_LIMIT + 1);
    }),
  );

  it.scoped("waits out a rate limit's retry-after before asking again", () =>
    Effect.gen(function* () {
      const calls = yield* Ref.make(0);

      const fiber = yield* callsOf(calls, (call) =>
        call === 1 ? Effect.fail(rateLimited(20_000)) : Effect.succeed("answered"),
      ).pipe(Effect.fork);

      yield* TestClock.adjust("10 seconds");

      expect(yield* Ref.get(calls)).toBe(1);

      yield* TestClock.adjust("15 seconds");

      expect(yield* Fiber.join(fiber)).toBe("answered");
      expect(yield* Ref.get(calls)).toBe(2);
    }),
  );
});
