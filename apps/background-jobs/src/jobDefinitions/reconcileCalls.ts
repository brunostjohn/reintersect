import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ReconcileCallsDefinition = defineJob({
  id: "reconcile-calls",
  payload: Schema.Struct({}),
});
