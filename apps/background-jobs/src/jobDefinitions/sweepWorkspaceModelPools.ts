import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepWorkspaceModelPoolsDefinition = defineJob({
  id: "sweep-workspace-model-pools",
  payload: Schema.Struct({}),
  concurrency: 1,
});
