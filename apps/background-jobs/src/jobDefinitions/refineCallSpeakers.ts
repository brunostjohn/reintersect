import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const RefineCallSpeakersDefinition = defineJob({
  id: "refine-call-speakers",
  payload: Schema.Struct({ callId: Schema.String }),
  concurrency: 2,
});
