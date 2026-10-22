import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendCallRecapEmailDefinition = defineJob({
  id: "send-call-recap-email",
  payload: Schema.Struct({ callInviteId: Schema.String, sentById: Schema.optional(Schema.String) }),
});
