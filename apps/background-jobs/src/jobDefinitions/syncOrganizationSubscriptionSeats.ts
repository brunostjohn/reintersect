import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncOrganizationSubscriptionSeatsDefinition = defineJob({
  id: "sync-organization-subscription-seats",
  payload: Schema.Struct({
    orgId: Schema.String,
  }),
});
