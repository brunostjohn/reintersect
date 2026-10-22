import { AppConversationUpdatedPayloadSchema } from "#apps/events/schemas";
import { defineJob } from "#lib/jobs/defineJob";

export const EmitAppConversationUpdatedEventsDefinition = defineJob({
  id: "emit-app-conversation-updated-events",
  payload: AppConversationUpdatedPayloadSchema,
});
