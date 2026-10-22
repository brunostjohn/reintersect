import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectPauseOrganizationDefinition = defineJob({
  id: "connect-pause-organization",
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
});
