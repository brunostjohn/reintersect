import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const REFRESH_REFERENCE_CONTEXTS_JOB = "refresh-reference-contexts";

export const RefreshReferenceContextsDefinition = defineJob({
  id: REFRESH_REFERENCE_CONTEXTS_JOB,
  payload: Schema.Struct({ organizationId: Schema.String, externalRef: Schema.String }),
});
