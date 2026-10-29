import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";
import { DETECT_STORY_THEMES_JOB, DetectStoryThemesPayload } from "#stories/jobs/contract";

export const DetectStoryThemesDefinition = defineJob({
  id: DETECT_STORY_THEMES_JOB,
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: DetectStoryThemesPayload,
  concurrency: 2,
});
