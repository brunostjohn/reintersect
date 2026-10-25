import { Effect } from "effect";
import { ScanOverdueExternalPromisesDefinition } from "#jobDefinitions/scanOverdueExternalPromises";
import { implementJob } from "#lib/jobs/index";
import { scanOverdueExternalPromises } from "#people/externalPromiseOverdue";

export const ScanOverdueExternalPromises = implementJob(ScanOverdueExternalPromisesDefinition, {
  run: Effect.fn("jobs.scanOverdueExternalPromises")(function* () {
    yield* scanOverdueExternalPromises;
  }),
});
