import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RemovePostDecisionNotificationsDefinition = defineJob({
  id: "remove-post-decision-notifications",
  payload: Schema.Struct({
    decisionId: Schema.String,
  }),
});
