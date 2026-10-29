import type { HomeBriefEvalError } from "./errors";
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { OPENROUTER_ONLY_FLAGS_MESSAGE } from "#evals/stories/commands/suiteArgs";
import { homeBriefCommandWithSubscription } from "./commands";

const refusal = (flags: ReadonlyArray<string>) =>
  Effect.flip(
    Option.getOrThrow(
      homeBriefCommandWithSubscription("run", ["fixtures", ...flags]),
    ) as Effect.Effect<void, HomeBriefEvalError>,
  );

describe("homeBriefCommandWithSubscription flags", () => {
  it("leaves validate and a run without a directory to other handlers", () => {
    expect(Option.isNone(homeBriefCommandWithSubscription("validate", ["fixtures"]))).toBe(true);
    expect(Option.isNone(homeBriefCommandWithSubscription("run", ["--runs=2"]))).toBe(true);
  });

  it.effect("refuses --runs outside 1..5 instead of clamping it", () =>
    Effect.gen(function* () {
      const tooMany = yield* refusal(["--runs=9"]);
      const none = yield* refusal(["--runs=0"]);
      const word = yield* refusal(["--runs=two"]);

      expect(tooMany._tag).toBe("HomeBriefEvalError");
      expect(tooMany.message).toContain("Invalid flags");
      expect(none.message).toContain("Invalid flags");
      expect(word.message).toContain("Invalid flags");
    }),
  );

  it.effect("refuses a flag it doesn't know, such as a misspelt --allow-paid", () =>
    Effect.gen(function* () {
      const error = yield* refusal(["--provider=OpenRouter", "--cap=1", "--alow-paid"]);

      expect(error.message).toContain("Invalid flags");
      expect(error.message).toContain("alow-paid");
    }),
  );

  it.effect("refuses --cap on the subscription route", () =>
    Effect.gen(function* () {
      const error = yield* refusal(["--cap=1"]);

      expect(error.message).toBe(OPENROUTER_ONLY_FLAGS_MESSAGE);
    }),
  );
});
