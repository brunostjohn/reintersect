import { defineJob } from "#lib/jobs/defineJob";
import { TranscribeVoiceMemoPayload } from "#voiceMemos/schema";

export const TRANSCRIBE_VOICE_MEMO_CONCURRENCY = 4;

export const TranscribeVoiceMemoDefinition = defineJob({
  id: "transcribe-voice-memo",
  concurrency: TRANSCRIBE_VOICE_MEMO_CONCURRENCY,
  payload: TranscribeVoiceMemoPayload,
});
