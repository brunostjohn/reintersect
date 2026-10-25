import { SweepPendingVoiceMemosDefinition } from "#jobDefinitions/sweepPendingVoiceMemos";
import { implementJob } from "#lib/jobs/index";
import { sweepPendingVoiceMemos } from "#voiceMemos/sweep";

export const SweepPendingVoiceMemos = implementJob(SweepPendingVoiceMemosDefinition, {
  run: () => sweepPendingVoiceMemos,
});
