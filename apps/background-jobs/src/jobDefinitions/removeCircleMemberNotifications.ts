import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RemoveCircleMemberNotificationsDefinition = defineJob({
  id: "remove-circle-member-notifications",
  payload: Schema.Struct({
    revocations: Schema.Array(
      Schema.Struct({
        teamId: Schema.String,
        memberId: Schema.String,
      }),
    ),
    revokedAt: Schema.Int,
  }),
});
