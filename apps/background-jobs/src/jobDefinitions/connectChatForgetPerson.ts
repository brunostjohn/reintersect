import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectChatForgetPersonDefinition = defineJob({
  id: "connect-chat-forget-person",
  payload: Schema.Struct({ peerId: Schema.String, externalUserId: Schema.String }),
});
