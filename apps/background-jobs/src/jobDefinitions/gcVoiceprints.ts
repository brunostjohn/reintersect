import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const GcVoiceprintsDefinition = defineJob({
  id: "gc-voiceprints",
  payload: Schema.Struct({}),
  concurrency: 1,
});
