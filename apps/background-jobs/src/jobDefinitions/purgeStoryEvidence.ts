import { defineJob } from "#lib/jobs/defineJob";
import { PURGE_STORY_EVIDENCE_JOB, PurgeStoryEvidencePayload } from "#stories/jobs/contract";

export const PurgeStoryEvidenceDefinition = defineJob({
  id: PURGE_STORY_EVIDENCE_JOB,
  payload: PurgeStoryEvidencePayload,
});
