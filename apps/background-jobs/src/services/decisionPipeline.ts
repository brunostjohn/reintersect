import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

interface DecisionPipelineSchedulerService {
  scheduleExtraction: (decisionRunId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
  scheduleComposition: (decisionRunId: string) => Effect.Effect<void, AddJobError | GetQueueError>;
}

export class DecisionPipelineScheduler extends Context.Tag(
  "@reintersect/background-jobs/DecisionPipelineScheduler",
)<DecisionPipelineScheduler, DecisionPipelineSchedulerService>() {}

export const DecisionPipelineSchedulerLive = Layer.effect(
  DecisionPipelineScheduler,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;

    return {
      scheduleExtraction: Effect.fn("decision.scheduleExtraction")(function* (
        decisionRunId: string,
      ) {
        yield* schedule("extract-post-decision", {
          payload: { decisionRunId },
          idempotencyKey: `${decisionRunId}-extract`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        });
      }),
      scheduleComposition: Effect.fn("decision.scheduleComposition")(function* (
        decisionRunId: string,
      ) {
        yield* schedule("compose-post-decision", {
          payload: { decisionRunId },
          idempotencyKey: `${decisionRunId}-compose`,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
        });
      }),
    };
  }),
);
