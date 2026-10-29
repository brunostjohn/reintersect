import { defineJob } from "#lib/jobs/defineJob";
import { SWEEP_STORY_CITATIONS_JOB, SweepStoryCitationsPayload } from "#stories/jobs/contract";

export const SweepStoryCitationsDefinition = defineJob({
  id: SWEEP_STORY_CITATIONS_JOB,
  payload: SweepStoryCitationsPayload,
});
