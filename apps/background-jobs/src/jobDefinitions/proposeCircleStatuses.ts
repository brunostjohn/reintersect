import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ProposeCircleStatusesDefinition = defineJob({
  id: "propose-circle-statuses",
  payload: Schema.Struct({
    teamId: Schema.optional(Schema.String),
    requestKey: Schema.optional(Schema.String),
  }),
});
