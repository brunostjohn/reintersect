import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepStaleGenerationsDefinition = defineJob({
  id: "sweep-stale-generations",
  payload: Schema.Struct({}),
});
