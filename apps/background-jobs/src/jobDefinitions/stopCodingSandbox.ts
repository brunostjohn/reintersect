import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const StopCodingSandboxDefinition = defineJob({
  id: "stop-coding-sandbox",
  payload: Schema.Struct({
    conversationId: Schema.String,
    lifecycleRevision: Schema.Int,
  }),
});
