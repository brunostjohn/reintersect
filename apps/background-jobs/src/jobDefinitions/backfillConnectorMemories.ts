import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const BackfillConnectorMemoriesDefinition = defineJob({
  id: "backfill-connector-memories",
  payload: Schema.Struct({ importId: Schema.String }),
  concurrency: 2,
});
