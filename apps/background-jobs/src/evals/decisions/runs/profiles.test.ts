import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Exit } from "effect";
import {
  DECISION_EVAL_PROFILES,
  missingDecisionEvalProfileSelectors,
  resolveDecisionEvalProfile,
} from "#evals/decisions/runs/profiles";

describe("decision eval profiles", () => {
  it("keeps the smoke counterfactual selectors together", () => {
    const { smoke } = DECISION_EVAL_PROFILES;

    expect(smoke.selectors).toEqual([
      "03",
      "05",
      "10",
      "13",
      "17",
      "21",
      "23",
      "31",
      "37",
      "38",
      "43",
      "44",
      "51",
    ]);
    expect(smoke.selectors).toEqual(expect.arrayContaining(["13", "17", "37", "38", "43", "44"]));
    expect(
      missingDecisionEvalProfileSelectors(
        smoke,
        Array.map(smoke.selectors, (id) => `${id}-fixture.json`),
      ),
    ).toEqual([]);
  });

  it("resolves candidate and baseline as full graded profiles", () => {
    expect(DECISION_EVAL_PROFILES.candidate).toMatchObject({
      selectors: null,
      runs: 1,
      graded: true,
    });
    expect(DECISION_EVAL_PROFILES.baseline).toMatchObject({
      selectors: null,
      runs: 3,
      graded: true,
    });
    expect(missingDecisionEvalProfileSelectors(DECISION_EVAL_PROFILES.baseline, [])).toEqual([]);
  });

  it.effect("rejects unknown profiles", () =>
    Effect.gen(function* () {
      const exit = yield* Effect.exit(resolveDecisionEvalProfile("not-a-profile"));

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        expect(exit.cause).toMatchObject({
          _tag: "Fail",
          error: { _tag: "UnknownDecisionEvalProfileError", profile: "not-a-profile" },
        });
      }
    }),
  );
});
