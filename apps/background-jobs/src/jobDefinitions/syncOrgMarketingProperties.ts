import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SyncOrgMarketingPropertiesDefinition = defineJob({
  id: "sync-org-marketing-properties",
  payload: Schema.Struct({
    organizationId: Schema.String,
  }),
});
