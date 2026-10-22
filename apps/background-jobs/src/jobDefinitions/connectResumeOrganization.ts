import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ConnectResumeOrganizationDefinition = defineJob({
  id: "connect-resume-organization",
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
});
