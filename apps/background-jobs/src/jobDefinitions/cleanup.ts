import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const IntegrationBlockPendingSweepDefinition = defineJob({
  id: "integration-block-pending-sweep",
  payload: Schema.Struct({}),
});
export const IntegrationBlockImageSweepDefinition = defineJob({
  id: "integration-block-image-sweep",
  payload: Schema.Struct({}),
});
