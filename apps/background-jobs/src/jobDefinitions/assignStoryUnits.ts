import { defineJob } from "#lib/jobs/defineJob";
import { ASSIGN_STORY_UNITS_JOB, AssignStoryUnitsPayload } from "#stories/jobs/contract";

export const AssignStoryUnitsDefinition = defineJob({
  id: ASSIGN_STORY_UNITS_JOB,
  payload: AssignStoryUnitsPayload,
  concurrency: 2,
});
