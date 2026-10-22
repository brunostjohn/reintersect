import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { RELAY_CALL_DO_IT_JOB_ID } from "#services/callDoItScheduling";

export const RelayCallDoItDefinition = defineJob({
  id: RELAY_CALL_DO_IT_JOB_ID,
  payload: Schema.Struct({ conversationId: Schema.String, assistantMessageId: Schema.String }),
});
