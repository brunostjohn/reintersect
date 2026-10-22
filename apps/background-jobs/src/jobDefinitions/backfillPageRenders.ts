import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BackfillPageRendersDefinition = defineJob({
  id: "backfill-page-renders",
  concurrency: 1,
  payload: Schema.Struct({
    after: Schema.optional(Schema.Struct({ createdAt: Schema.Date, id: Schema.String })),
  }),
});
