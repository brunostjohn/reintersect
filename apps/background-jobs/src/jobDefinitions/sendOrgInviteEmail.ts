import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SendOrgInviteEmailDefinition = defineJob({
  id: "send-org-invite-email",
  payload: Schema.Struct({
    email: Schema.String,
    inviterName: Schema.String,
    organizationName: Schema.String,
    id: Schema.String,
    organizationId: Schema.optional(Schema.String),
    inviterMemberId: Schema.optional(Schema.String),
  }),
});
