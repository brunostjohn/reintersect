import { Effect, Schema } from "effect";
import { settleConversionTransitions } from "#connect/conversion";
import { createJob } from "#lib/jobs/index";

export const ConnectConversionTransitions = createJob({
  id: "connect-conversion-transitions",
  payload: Schema.Struct({}),
  concurrency: 1,
  run: Effect.fn("ConnectConversionTransitionsJob.run")(function* () {
    yield* settleConversionTransitions;
  }),
});
