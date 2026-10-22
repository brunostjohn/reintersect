import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BACKFILL_PROVENANCE_RESOURCES_JOB = "backfill-provenance-resources";

export const BackfillProvenanceResourcesDefinition = defineJob({
  id: BACKFILL_PROVENANCE_RESOURCES_JOB,
  payload: Schema.Struct({ organizationId: Schema.String }),
  concurrency: 1,
});
