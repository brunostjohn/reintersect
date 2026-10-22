import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserCreatedWorkspaceInMarketingDefinition = defineJob({
  id: "record-user-created-workspace-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    organizationId: Schema.String,
    organizationName: Schema.String,
    trialEndsAt: Schema.optional(Schema.String),
  }),
});
