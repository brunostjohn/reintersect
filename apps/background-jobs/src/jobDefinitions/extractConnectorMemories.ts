import { ConnectorMemoryJobEventSchema } from "@reintersect/effect/schema";
import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const JOB_ID = "extract-connector-memories";

export const ExtractConnectorMemoriesDefinition = defineJob({
  id: JOB_ID,
  payload: Schema.Struct({
    organizationId: Schema.String,
    event: ConnectorMemoryJobEventSchema,
  }),
  concurrency: 2,
});
