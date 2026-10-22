import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendMagicLinkEmailDefinition = defineJob({
  id: "send-magic-link-email",
  payload: Schema.Struct({
    email: Schema.String,
    url: Schema.String,
  }),
});
