import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CancelActivityRequestsDefinition = defineJob({
  id: "cancel-activity-requests",
  payload: Schema.Struct({ requestIdentity: Schema.NonEmptyString }),
});
