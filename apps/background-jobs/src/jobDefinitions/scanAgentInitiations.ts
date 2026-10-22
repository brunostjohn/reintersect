import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SCAN_JOB_ID = "scan-agent-initiations";

export const ScanAgentInitiationsDefinition = defineJob({
  id: SCAN_JOB_ID,
  payload: Schema.Struct({
    forceAllHours: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
  concurrency: 1,
});
