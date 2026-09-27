import { Effect, Schema } from "effect";
import { BackfillRunner } from "#backfills/central/scheduling";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";

export const RunBackfill = createJob({
  id: "run-backfill",
  payload: Schema.Struct({ runId: Schema.String }),
  concurrency: 10,
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  run: Effect.fn("jobs.runBackfill")(function* ({ runId }) {
    const runner = yield* BackfillRunner;

    yield* runner.run(runId);
  }),
  onFinalFailure: Effect.fn("jobs.runBackfill.failed")(function* ({ runId }) {
    const runner = yield* BackfillRunner;

    yield* runner.fail(runId);
  }),
});
