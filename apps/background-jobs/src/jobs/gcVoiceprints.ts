import { Effect } from "effect";
import { GcVoiceprintsDefinition } from "#jobDefinitions/gcVoiceprints";
import { implementJob } from "#lib/jobs/index";
import { sweepVoiceStorage } from "#voiceGc/sweep";

export const GcVoiceprints = implementJob(GcVoiceprintsDefinition, {
  run: () => Effect.asVoid(sweepVoiceStorage),
});
