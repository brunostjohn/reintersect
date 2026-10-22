import { Effect } from "effect";
import { BackfillRunner } from "#backfills/central/scheduling";
import { RunBackfillDefinition } from "#jobDefinitions/runBackfill";
import { implementJob } from "#lib/jobs/index";

export const RunBackfill = implementJob(RunBackfillDefinition, {
  run: Effect.fn("jobs.runBackfill")(function* ({ runId }) {
    const runner = yield* BackfillRunner;

    yield* runner.run(runId);
  }),
  onFinalFailure: Effect.fn("jobs.runBackfill.failed")(function* ({ runId }) {
    const runner = yield* BackfillRunner;

    yield* runner.fail(runId);
  }),
});
