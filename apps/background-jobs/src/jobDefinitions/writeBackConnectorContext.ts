import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";
import { WriteBackTriggerSchema } from "#memory/connectorScheduling";

export const JOB_ID = "write-back-connector-context";

export const WriteBackConnectorContextDefinition = defineJob({
  id: JOB_ID,
  payload: Schema.Struct({
    organizationId: Schema.String,
    trigger: WriteBackTriggerSchema,
    memoryIds: Schema.Array(Schema.String),
  }),
  concurrency: 2,
});
