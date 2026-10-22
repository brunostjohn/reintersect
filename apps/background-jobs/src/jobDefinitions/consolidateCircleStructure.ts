import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConsolidateCircleStructureDefinition = defineJob({
  id: "consolidate-circle-structure",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    requestKey: Schema.optional(Schema.String),
    day: Schema.optional(Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2}$/))),
  }),
});
