import { defineJob } from "#lib/jobs/defineJob";
import { VoiceMemoTopicsPayload } from "#voiceMemos/schema";

export const StructureVoiceMemoTopicsDefinition = defineJob({
  id: "structure-voice-memo-topics",
  payload: VoiceMemoTopicsPayload,
});
