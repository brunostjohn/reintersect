import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Exit, Fiber, TestClock } from "effect";
import { StoryRoomJobTimeoutError } from "./errors.ts";
import { detectionBudgetOf, withStoryRoomBudget } from "./limits.ts";

const BUDGET = {
  job: "detect",
  organizationId: "org-limits",
  roomKey: "workspace",
  budget: Duration.minutes(30),
} as const;

describe("withStoryRoomBudget", () => {
  it.effect("fails a run that outlasts its budget with a retryable timeout error", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.fork(Effect.never.pipe(withStoryRoomBudget(BUDGET)));

      yield* TestClock.adjust(Duration.minutes(30));

      const exit = yield* Fiber.await(fiber);

      expect(exit).toEqual(
        Exit.fail(
          new StoryRoomJobTimeoutError({
            job: "detect",
            organizationId: "org-limits",
            roomKey: "workspace",
            budgetMs: Duration.toMillis(Duration.minutes(30)),
          }),
        ),
      );
    }),
  );

  it.effect("passes a run that finishes inside its budget through unchanged", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.fork(
        Effect.sleep(Duration.minutes(29)).pipe(Effect.as("done"), withStoryRoomBudget(BUDGET)),
      );

      yield* TestClock.adjust(Duration.minutes(29));

      expect(yield* Fiber.await(fiber)).toEqual(Exit.succeed("done"));
    }),
  );
});

describe("detectionBudgetOf", () => {
  it("gives an import run two hours and every other trigger thirty minutes", () => {
    expect(Duration.toMinutes(detectionBudgetOf("import"))).toBe(120);
    expect(Duration.toMinutes(detectionBudgetOf("pool"))).toBe(30);
    expect(Duration.toMinutes(detectionBudgetOf("nightly"))).toBe(30);
    expect(Duration.toMinutes(detectionBudgetOf("backfill"))).toBe(30);
  });

  it.effect("lets an import run go past thirty minutes while a pool run stops there", () =>
    Effect.gen(function* () {
      const runFor = (trigger: "import" | "pool") =>
        Effect.fork(
          Effect.sleep(Duration.minutes(45)).pipe(
            Effect.as(trigger),
            withStoryRoomBudget({ ...BUDGET, budget: detectionBudgetOf(trigger) }),
          ),
        );

      const importRun = yield* runFor("import");
      const poolRun = yield* runFor("pool");

      yield* TestClock.adjust(Duration.minutes(45));

      expect(yield* Fiber.await(importRun)).toEqual(Exit.succeed("import"));
      expect(yield* Fiber.await(poolRun)).toEqual(
        Exit.fail(
          new StoryRoomJobTimeoutError({
            job: "detect",
            organizationId: "org-limits",
            roomKey: "workspace",
            budgetMs: Duration.toMillis(Duration.minutes(30)),
          }),
        ),
      );
    }),
  );
});
