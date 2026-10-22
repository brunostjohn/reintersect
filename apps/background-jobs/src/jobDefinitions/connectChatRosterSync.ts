import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectChatRosterSyncDefinition = defineJob({
  id: "connect-chat-roster-sync",
  payload: Schema.Struct({
    peerId: Schema.String,
    externalUserIds: Schema.optional(Schema.Array(Schema.String)),
  }),
});
