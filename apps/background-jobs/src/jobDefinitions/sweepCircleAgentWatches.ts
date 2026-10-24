import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepCircleAgentWatchesDefinition = defineJob({
  id: "sweep-circle-agent-watches",
  payload: Schema.Struct({}),
  concurrency: 1,
});
