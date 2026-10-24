import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepCircleAgentNotesDefinition = defineJob({
  id: "sweep-circle-agent-notes",
  payload: Schema.Struct({}),
  concurrency: 1,
});
