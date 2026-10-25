import { defineJob } from "#lib/jobs/defineJob";
import { RefreshVoiceMemoSummaryPayload } from "#voiceMemos/schema";

export const RefreshVoiceMemoSummaryDefinition = defineJob({
  id: "refresh-voice-memo-summary",
  payload: RefreshVoiceMemoSummaryPayload,
});
