import { Effect, Schema } from "effect";
import { expireStaleCallUrgency, wakeDueSnoozes } from "#home/activitySweep";
import { createJob } from "#lib/jobs/index";

const sweepActivity = Effect.gen(function* () {
  yield* wakeDueSnoozes;
  yield* expireStaleCallUrgency;
}).pipe(Effect.withSpan("SweepActivityJob.run"));

export const SweepActivity = createJob({
  id: "sweep-activity",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: () => sweepActivity,
});
