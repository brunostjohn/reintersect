import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendCallReminderDefinition = defineJob({
  id: "send-call-reminder",
  payload: Schema.Struct({
    callId: Schema.String,
    scheduledForMs: Schema.Number,
  }),
});
