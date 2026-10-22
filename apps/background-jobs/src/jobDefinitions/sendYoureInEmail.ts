import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendYoureInEmailDefinition = defineJob({
  id: "send-youre-in-email",
  payload: Schema.Struct({
    email: Schema.String,
    senderEmail: Schema.optional(Schema.String),
  }),
});
