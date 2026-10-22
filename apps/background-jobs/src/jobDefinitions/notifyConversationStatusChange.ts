import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const NotifyConversationStatusChangeDefinition = defineJob({
  id: "notify-conversation-status-change",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    changeId: Schema.String,
  }),
});
