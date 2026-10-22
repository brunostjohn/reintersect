import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepRepositoryMemoryAvailabilityDefinition = defineJob({
  id: "sweep-repository-memory-availability",
  payload: Schema.Struct({}),
  concurrency: 1,
});
