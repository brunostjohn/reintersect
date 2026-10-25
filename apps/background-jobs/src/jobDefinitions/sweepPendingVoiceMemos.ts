import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const SweepPendingVoiceMemosDefinition = defineJob({
  id: "sweep-pending-voice-memos",
  payload: Schema.Struct({}),
});
