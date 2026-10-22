import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RefreshMemoryProfileDefinition = defineJob({
  id: "refresh-memory-profile",
  payload: Schema.Struct({
    bypassThrottle: Schema.optionalWith(Schema.Boolean, { default: () => false }),
    organizationId: Schema.String,
    scopeKey: Schema.String,
  }),
  concurrency: 4,
});
