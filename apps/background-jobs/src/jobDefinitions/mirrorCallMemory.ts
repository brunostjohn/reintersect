import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MirrorCallMemoryDefinition = defineJob({
  id: "mirror-call-memory",
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
  concurrency: 4,
});
