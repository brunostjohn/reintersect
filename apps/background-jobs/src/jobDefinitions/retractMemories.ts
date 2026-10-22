import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RetractMemoriesDefinition = defineJob({
  id: "retract-memories",
  payload: Schema.Struct({
    organizationId: Schema.String,
    memoryIds: Schema.Array(Schema.String),
  }),
  concurrency: 2,
});
