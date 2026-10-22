import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const PurgeCallRecapPayload = Schema.Struct({ callId: Schema.String });

export const PurgeCallRecapDefinition = defineJob({
  id: "purge-call-recap",
  payload: PurgeCallRecapPayload,
});
