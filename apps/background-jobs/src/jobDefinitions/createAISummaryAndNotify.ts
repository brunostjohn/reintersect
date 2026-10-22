import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const CreateAISummaryAndNotifyDefinition = defineJob({
  id: "create-ai-summary-and-notify",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    userId: Schema.String,
    orgId: Schema.String,
    mentionedMemberIds: Schema.Array(Schema.String),
  }),
});
