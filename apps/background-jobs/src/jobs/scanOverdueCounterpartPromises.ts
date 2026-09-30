import { Effect, Schema } from "effect";
import { scanOverdueCounterpartPromises } from "#calls/counterparts/overdue";
import { createJob } from "#lib/jobs/index";

export const ScanOverdueCounterpartPromises = createJob({
  id: "scan-overdue-counterpart-promises",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("jobs.scanOverdueCounterpartPromises")(function* () {
    yield* scanOverdueCounterpartPromises;
  }),
});
