import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RemoveWorkspaceMemberNotificationsDefinition = defineJob({
  id: "remove-workspace-member-notifications",
  payload: Schema.Struct({
    memberId: Schema.String,
    revokedAt: Schema.Int,
  }),
});
