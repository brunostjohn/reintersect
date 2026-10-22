import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReconcileVideoAssetsDefinition = defineJob({
  id: "reconcile-video-assets",
  concurrency: 1,
  payload: Schema.Struct({}),
});
