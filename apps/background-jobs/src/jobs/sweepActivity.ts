import { Effect } from "effect";
import { expireStaleCallRequests, wakeDueSnoozes } from "#home/activitySweep";
import { SweepActivityDefinition } from "#jobDefinitions/sweepActivity";
import { implementJob } from "#lib/jobs/index";

const sweepActivity = Effect.gen(function* () {
  yield* wakeDueSnoozes;
  yield* expireStaleCallRequests;
}).pipe(Effect.withSpan("SweepActivityJob.run"));

export const SweepActivity = implementJob(SweepActivityDefinition, {
  run: () => sweepActivity,
});
