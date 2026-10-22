import { ConversationStatusEventPayload } from "#circleChat/status/schema";
import { defineJob } from "#lib/jobs/defineJob";

export const ApplyConversationStatusEventDefinition = defineJob({
  id: "apply-conversation-status-event",
  payload: ConversationStatusEventPayload,
});
