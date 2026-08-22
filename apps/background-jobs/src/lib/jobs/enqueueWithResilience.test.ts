import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Fiber, Logger, Random, Ref, Schema, TestClock } from "effect";
import { enqueueWithResilience } from "#lib/jobs/enqueueWithResilience";

interface CapturedLog {
  level: string;
  message: unknown;
}

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

class EnqueueTestError extends Schema.TaggedError<EnqueueTestError>()("EnqueueTestError", {
  message: Schema.String,
}) {}

describe("enqueueWithResilience", () => {
  it.effect("warns for retries and records their count on the enqueue span", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const attempts = yield* Ref.make(0);
      const operation = Ref.updateAndGet(attempts, (count) => count + 1).pipe(
        Effect.flatMap((attempt) =>
          attempt < 3
            ? Effect.fail(new EnqueueTestError({ message: "Redis unavailable" }))
            : Effect.currentSpan.pipe(Effect.orDie),
        ),
      );
      const fiber = yield* enqueueWithResilience({
        effect: operation,
        jobId: "job-definition",
      }).pipe(
        Effect.withRandom(Random.fixed([0.5])),
        Effect.provide(captureLogs(logs)),
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.seconds(5));

      const span = yield* Fiber.join(fiber);

      expect(yield* Ref.get(attempts)).toBe(3);
      expect(span.attributes.get("bullmq.enqueue.retry_count")).toBe(2);
      expect(logs).toEqual(
        expect.arrayContaining([
          { level: "WARN", message: ["Retrying background job enqueue", expect.any(Object)] },
          { level: "WARN", message: ["Retrying background job enqueue", expect.any(Object)] },
        ]),
      );
      expect(logs.some(({ level }) => level === "ERROR")).toBe(false);
    }),
  );

  it.effect("reports one final failure and returns the original error after retries", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const error = new EnqueueTestError({ message: "Redis unavailable" });

      const fiber = yield* enqueueWithResilience({
        effect: Effect.fail(error),
        jobId: "waitlist-job",
      }).pipe(
        Effect.withRandom(Random.fixed([0.5])),
        Effect.provide(captureLogs(logs)),
        Effect.exit,
        Effect.fork,
      );

      yield* TestClock.adjust(Duration.seconds(5));
      const exit = yield* Fiber.join(fiber);

      expect(exit).toEqual(Exit.fail(error));
      expect(logs.filter(({ level }) => level === "WARN")).toHaveLength(3);
      expect(logs.filter(({ level }) => level === "ERROR")).toHaveLength(1);
    }),
  );
});
