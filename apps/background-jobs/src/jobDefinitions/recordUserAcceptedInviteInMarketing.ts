import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RecordUserAcceptedInviteInMarketingDefinition = defineJob({
  id: "record-user-accepted-invite-in-marketing",
  payload: Schema.Struct({
    userId: Schema.String,
    organizationId: Schema.String,
  }),
});
