import { Effect, Schema } from "effect";
import { DM_REFERENCES_JOB } from "#dmExtras/referenceJob";
import { bindDirectMessageReferences } from "#dmExtras/references";
import { createJob } from "#lib/jobs/index";

export const BindDirectMessageReferences = createJob({
  id: DM_REFERENCES_JOB,
  payload: Schema.Struct({ messageId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.bindDirectMessageReferences")(function* ({ messageId }) {
    yield* bindDirectMessageReferences(messageId);
  }),
});
