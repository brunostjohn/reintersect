import { Effect } from "effect";
import { settleConversionTransitions } from "#connect/conversion";
import { ConnectConversionTransitionsDefinition } from "#jobDefinitions/connectConversionTransitions";
import { implementJob } from "#lib/jobs/index";

export const ConnectConversionTransitions = implementJob(ConnectConversionTransitionsDefinition, {
  run: Effect.fn("ConnectConversionTransitionsJob.run")(function* () {
    yield* settleConversionTransitions;
  }),
});
