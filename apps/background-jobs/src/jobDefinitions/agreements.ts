import { AppConversationAgreedPayloadSchema } from "#apps/events/schemas";
import { defineJob } from "#lib/jobs/defineJob";

export const EmitAppConversationAgreedEventsDefinition = defineJob({
  id: "emit-app-conversation-agreed-events",
  payload: AppConversationAgreedPayloadSchema,
});
