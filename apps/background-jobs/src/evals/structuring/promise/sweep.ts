import type { Option } from "effect";
import type { PromiseAnswer } from "#dmExtras/promises/prompt";
import type { PromiseScoringCase } from "#evals/structuring/promise/score";
import type { PromiseExample } from "#evals/structuring/promise/types";
import { Array } from "effect";
import { outcomeAt } from "#evals/structuring/promise/outcome";
import { scorePromises } from "#evals/structuring/promise/score";

const SWEEP_STEPS = 10;

export const PROMISE_SWEEP_CUTOFFS: ReadonlyArray<number> = Array.makeBy(
  SWEEP_STEPS,
  (step) => (50 + 5 * step) / 100,
);

export interface AnsweredPromiseCase {
  readonly example: PromiseExample;
  readonly shownMessageIds: ReadonlyArray<string>;
  readonly answer: Option.Option<PromiseAnswer>;
}

export const scoringCasesAt = (cases: ReadonlyArray<AnsweredPromiseCase>, minConfidence: number) =>
  Array.map(
    cases,
    ({ example, shownMessageIds, answer }): PromiseScoringCase => ({
      example,
      shownMessageIds,
      outcome: outcomeAt({ example, answer, minConfidence }),
    }),
  );

export const sweepPromises = (cases: ReadonlyArray<AnsweredPromiseCase>) =>
  Array.map(PROMISE_SWEEP_CUTOFFS, (minConfidence) => {
    const { detection, inventedDue, changes } = scorePromises(scoringCasesAt(cases, minConfidence));

    return {
      minConfidence,
      predicted: detection.predicted,
      truePositives: detection.truePositives,
      precision: detection.precision,
      recall: detection.recall,
      f1: detection.f1,
      invented: inventedDue.invented,
      unstated: inventedDue.unstated,
      inventedDueRate: inventedDue.rate,
      changesExpected: changes.all.expected,
      changesRight: changes.all.right,
      falseClosures: changes.falseClosures,
    };
  });
