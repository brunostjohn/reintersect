import { Effect } from "effect";
import { scanOverdueCounterpartPromises } from "#calls/counterparts/overdue";
import { ScanOverdueCounterpartPromisesDefinition } from "#jobDefinitions/scanOverdueCounterpartPromises";
import { implementJob } from "#lib/jobs/index";

export const ScanOverdueCounterpartPromises = implementJob(
  ScanOverdueCounterpartPromisesDefinition,
  {
    run: Effect.fn("jobs.scanOverdueCounterpartPromises")(function* () {
      yield* scanOverdueCounterpartPromises;
    }),
  },
);
