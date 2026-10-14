import { Effect, Schema } from "effect";
import { CALL_PROMISES_JOB } from "#dmExtras/constants";
import { extractCallPromises } from "#dmExtras/promises/call";
import { createJob } from "#lib/jobs/index";

export const ExtractCallPromises = createJob({
  id: CALL_PROMISES_JOB,
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
  run: Effect.fn("ExtractCallPromisesJob.run")(function* (payload) {
    yield* extractCallPromises(payload);
  }),
});
