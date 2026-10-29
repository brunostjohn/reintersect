import { defineJob } from "#lib/jobs/defineJob";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "#stories/regate/contract";

export const RegateStorySourcesDefinition = defineJob({
  id: REGATE_STORY_SOURCES_JOB,
  payload: RegateStorySourcesPayload,
});
