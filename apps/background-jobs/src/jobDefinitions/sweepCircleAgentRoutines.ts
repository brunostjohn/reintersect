import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepCircleAgentRoutinesDefinition = defineJob({
  id: "sweep-circle-agent-routines",
  payload: Schema.Struct({}),
  concurrency: 1,
});
