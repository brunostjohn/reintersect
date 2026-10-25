import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MergePersonsDefinition = defineJob({
  id: "merge-persons",
  payload: Schema.Struct({
    organizationId: Schema.String,
    sourceId: Schema.String,
    targetId: Schema.String,
    mergedById: Schema.NullOr(Schema.String),
  }),
});
