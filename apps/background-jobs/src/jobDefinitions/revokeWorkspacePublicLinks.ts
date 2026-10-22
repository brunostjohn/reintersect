import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RevokeWorkspacePublicLinksDefinition = defineJob({
  id: "revoke-workspace-public-links",
  payload: Schema.Struct({ organizationId: Schema.String, sharedBefore: Schema.Date }),
});
