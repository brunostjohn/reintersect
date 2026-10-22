import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RESOLVE_CONNECTOR_RESOURCES_JOB = "resolve-connector-resources";

export const ResolveConnectorResourcesDefinition = defineJob({
  id: RESOLVE_CONNECTOR_RESOURCES_JOB,
  payload: Schema.Struct({ organizationId: Schema.optional(Schema.String) }),
  concurrency: 1,
});
