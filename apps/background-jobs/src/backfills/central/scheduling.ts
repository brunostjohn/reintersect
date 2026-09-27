import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { Context, Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

export class BackfillRunner extends Context.Tag("BackfillCentral/Runner")<
  BackfillRunner,
  {
    readonly run: (runId: string) => Effect.Effect<void, unknown>;
    readonly fail: (runId: string) => Effect.Effect<void, unknown>;
  }
>() {}

export class BackfillScheduling extends Context.Tag("BackfillCentral/Scheduling")<
  BackfillScheduling,
  { readonly schedule: (runId: string) => Effect.Effect<void, AddJobError | GetQueueError> }
>() {}

export const BackfillSchedulingLive = Layer.effect(
  BackfillScheduling,
  Effect.gen(function* () {
    const jobs = yield* BackgroundJobs;

    return {
      schedule: (runId: string) =>
        jobs("run-backfill", {
          payload: { runId },
          idempotencyKey: runId,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 },
          removeOnComplete: true,
          removeOnFail: true,
        }).pipe(Effect.asVoid),
    };
  }),
);
