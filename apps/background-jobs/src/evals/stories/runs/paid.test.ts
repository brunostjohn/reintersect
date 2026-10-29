import type { PricedStoryCalls } from "#evals/stories/types";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Option } from "effect";
import { StoryRouteChoice } from "#evals/stories/routes/types";
import { enforceStoryRouteSpend } from "#evals/stories/runs/paid";

const priced = (overrides: Partial<PricedStoryCalls>): PricedStoryCalls => ({
  label: "writer pass",
  model: "openai/gpt-6.1-sol",
  reasoning: "medium",
  route: "openrouter",
  kind: "run",
  calls: 10,
  inputTokens: 1000,
  outputTokens: 100,
  usd: Option.some(1),
  ...overrides,
});

const openRouter = (allowPaid: boolean) => StoryRouteChoice.OpenRouter({ capUsd: 5, allowPaid });

const spend = (route: StoryRouteChoice, rows: ReadonlyArray<PricedStoryCalls>) =>
  enforceStoryRouteSpend({ route, priced: rows, command: "stories write" });

describe("enforceStoryRouteSpend", () => {
  it.effect("refuses an OpenRouter run without --allow-paid, even under the cap", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(spend(openRouter(false), [priced({})]));

      expect(error._tag).toBe("StoriesPaidRunRefusedError");
      expect(error.message).toContain("--allow-paid");
    }),
  );

  it.effect("refuses when an OpenRouter run row has no catalogue price", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        spend(openRouter(true), [priced({}), priced({ label: "judge", usd: Option.none() })]),
      );

      expect(error._tag).toBe("StoriesPaidRunRefusedError");
      expect(error.message).toContain("1 estimate rows have no catalogue price");
    }),
  );

  it.effect("refuses when the estimate is above the cap", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        spend(openRouter(true), [priced({ usd: Option.some(3) }), priced({ usd: Option.some(3) })]),
      );

      expect(error._tag).toBe("StoriesPaidRunRefusedError");
      expect(error.message).toContain("$6.00 is above --cap=5");
    }),
  );

  it.effect(
    "lets a priced run under the cap through, leaving calibration rows out of the sum",
    () =>
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          spend(openRouter(true), [
            priced({ usd: Option.some(4) }),
            priced({ kind: "calibration", usd: Option.some(40) }),
            priced({ kind: "calibration", usd: Option.none() }),
            priced({ route: "subscription", usd: Option.some(0) }),
          ]),
        );

        expect(Exit.isSuccess(exit)).toBe(true);
      }),
  );

  it.effect("never gates the subscription route", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(
        spend(StoryRouteChoice.Subscription({ provider: Option.none() }), [
          priced({ usd: Option.none() }),
        ]),
      );

      expect(Exit.isSuccess(exit)).toBe(true);
    }),
  );
});
