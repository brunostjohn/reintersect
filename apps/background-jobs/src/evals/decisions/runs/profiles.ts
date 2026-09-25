import { Array, Effect, Schema } from "effect";

const SMOKE_SELECTORS = [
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
] as const;

export const DECISION_EVAL_PROFILES = {
  smoke: {
    name: "smoke",
    selectors: SMOKE_SELECTORS,
    runs: 1,
    graded: false,
  },
  candidate: {
    name: "candidate",
    selectors: null,
    runs: 1,
    graded: true,
  },
  baseline: {
    name: "baseline",
    selectors: null,
    runs: 3,
    graded: true,
  },
} as const;

export type DecisionEvalProfileName = keyof typeof DECISION_EVAL_PROFILES;
export type DecisionEvalProfile = (typeof DECISION_EVAL_PROFILES)[DecisionEvalProfileName];

export class UnknownDecisionEvalProfileError extends Schema.TaggedError<UnknownDecisionEvalProfileError>()(
  "UnknownDecisionEvalProfileError",
  { profile: Schema.String },
) {}

export const resolveDecisionEvalProfile = Effect.fn("evals.decisions.resolveProfile")(function* (
  profile: string,
) {
  const resolved = DECISION_EVAL_PROFILES[profile as DecisionEvalProfileName];

  if (resolved === undefined) {
    return yield* new UnknownDecisionEvalProfileError({ profile });
  }

  return resolved;
});

const fixtureMatchesSelector = (fixtureName: string, selector: string) =>
  fixtureName === selector || fixtureName.startsWith(`${selector}-`);

export const missingDecisionEvalProfileSelectors = (
  profile: DecisionEvalProfile,
  fixtureNames: readonly string[],
) =>
  profile.selectors === null
    ? Array.empty<string>()
    : Array.filter(
        profile.selectors,
        (selector) =>
          !Array.some(fixtureNames, (fixtureName) => fixtureMatchesSelector(fixtureName, selector)),
      );
