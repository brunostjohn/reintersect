import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BackfillVideoFileNodesDefinition = defineJob({
  id: "backfill-video-file-nodes",
  payload: Schema.Struct({
    organizationId: Schema.optional(Schema.String),
    dryRun: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
});
