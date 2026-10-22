import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepPendingTaskContinuationsDefinition = defineJob({
  id: "sweep-pending-task-continuations",
  payload: Schema.Struct({}),
});
