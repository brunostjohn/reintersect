import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReconcileImageTransformsDefinition = defineJob({
  id: "reconcile-image-transforms",
  concurrency: 1,
  payload: Schema.Struct({
    drain: Schema.optionalWith(Schema.Boolean, { default: () => false }),
  }),
});
