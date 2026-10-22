import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const EmitAppConversationEventsDefinition = defineJob({
  id: "emit-app-conversation-events",
  payload: Schema.Struct({ kind: Schema.Literal("post", "reply"), id: Schema.String }),
});
