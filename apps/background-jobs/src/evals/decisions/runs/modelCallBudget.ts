import { Effect } from "effect";
import { evalCorpusConcurrency } from "#evals/corpus";

export interface EvalModelCallBudget {
  readonly concurrency: number;
  readonly withPermit: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

export const makeEvalModelCallBudget = Effect.fn("evals.decisions.modelCallBudget")(function* () {
  const concurrency = yield* evalCorpusConcurrency;
  const semaphore = yield* Effect.makeSemaphore(concurrency);

  return {
    concurrency,
    withPermit: semaphore.withPermits(1),
  } satisfies EvalModelCallBudget;
});
