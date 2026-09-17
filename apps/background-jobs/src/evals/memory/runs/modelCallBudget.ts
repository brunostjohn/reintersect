import { AiError } from "@effect/ai";
import { Config, Duration, Effect, Schedule } from "effect";
import { makeModelRetrySchedule } from "#ai/modelResilience";

const MALFORMED_OUTPUT_RETRIES = 2;

const isMalformedOutput = (error: unknown) =>
  AiError.isAiError(error) && error._tag === "MalformedOutput";

export const MEMORY_EVAL_MODEL_RETRY = makeModelRetrySchedule({
  base: Duration.seconds(2),
  delayCap: Duration.seconds(20),
  totalBudget: Duration.minutes(4),
});

export const MEMORY_EVAL_MALFORMED_OUTPUT_RETRY = Schedule.recurs(MALFORMED_OUTPUT_RETRIES).pipe(
  Schedule.whileInput(isMalformedOutput),
);

const MEMORY_EVAL_CONCURRENCY = 8;

const MEMORY_EVAL_MAX_CONCURRENCY = 16;

const memoryEvalConcurrency = Config.integer("MEMORY_EVAL_CONCURRENCY").pipe(
  Config.withDefault(MEMORY_EVAL_CONCURRENCY),
  Config.map((value) => Math.min(Math.max(value, 1), MEMORY_EVAL_MAX_CONCURRENCY)),
);

export interface MemoryEvalModelCallBudget {
  readonly concurrency: number;
  readonly withPermit: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
}

export const makeMemoryEvalModelCallBudget = Effect.fn("evals.memory.modelCallBudget")(
  function* () {
    const concurrency = yield* memoryEvalConcurrency;
    const semaphore = yield* Effect.makeSemaphore(concurrency);

    return {
      concurrency,
      withPermit: semaphore.withPermits(1),
    } satisfies MemoryEvalModelCallBudget;
  },
);
