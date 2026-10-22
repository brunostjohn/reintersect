import { Effect } from "effect";
import { expireStaleCallUrgency, wakeDueSnoozes } from "#home/activitySweep";
import { SweepActivityDefinition } from "#jobDefinitions/sweepActivity";
import { implementJob } from "#lib/jobs/index";

const sweepActivity = Effect.gen(function* () {
  yield* wakeDueSnoozes;
  yield* expireStaleCallUrgency;
}).pipe(Effect.withSpan("SweepActivityJob.run"));

export const SweepActivity = implementJob(SweepActivityDefinition, {
  run: () => sweepActivity,
});
