import { AppMessageFiledPayloadSchema } from "#apps/events/schemas";
import { defineJob } from "#lib/jobs/defineJob";

export const EmitAppMessageFiledEventsDefinition = defineJob({
  id: "emit-app-message-filed-events",
  payload: AppMessageFiledPayloadSchema,
});
