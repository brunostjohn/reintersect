import { PurgeStoryEvidenceDefinition } from "#jobDefinitions/purgeStoryEvidence";
import { implementJob } from "#lib/jobs/index";
import { requeueExhaustedEvidencePurge, runEvidencePurge } from "#stories/purge/run";

export const PurgeStoryEvidence = implementJob(PurgeStoryEvidenceDefinition, {
  run: runEvidencePurge,
  onFinalFailure: requeueExhaustedEvidencePurge,
});
