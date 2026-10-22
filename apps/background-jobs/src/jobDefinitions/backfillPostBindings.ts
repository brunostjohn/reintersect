import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BACKFILL_POST_BINDINGS_JOB = "backfill-post-bindings";

export const BackfillPostBindingsDefinition = defineJob({
  id: BACKFILL_POST_BINDINGS_JOB,
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
});
