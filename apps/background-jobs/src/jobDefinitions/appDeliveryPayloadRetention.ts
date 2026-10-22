import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const PruneAppDeliveryPayloadsDefinition = defineJob({
  id: "prune-app-delivery-payloads",
  payload: Schema.Struct({}),
});
