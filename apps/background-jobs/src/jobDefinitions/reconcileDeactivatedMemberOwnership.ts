import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReconcileDeactivatedMemberOwnershipDefinition = defineJob({
  id: "reconcile-deactivated-member-ownership",
  payload: Schema.Struct({
    memberId: Schema.String,
    orgId: Schema.String,
    teamIds: Schema.Array(Schema.String),
  }),
});
