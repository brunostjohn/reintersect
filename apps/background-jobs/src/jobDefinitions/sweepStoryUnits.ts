import { defineJob } from "#lib/jobs/defineJob";
import { SWEEP_STORY_UNITS_JOB, SweepStoryUnitsPayload } from "#stories/jobs/contract";

export const SweepStoryUnitsDefinition = defineJob({
  id: SWEEP_STORY_UNITS_JOB,
  payload: SweepStoryUnitsPayload,
  concurrency: 2,
});
