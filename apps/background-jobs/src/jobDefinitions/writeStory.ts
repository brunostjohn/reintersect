import { defineJob } from "#lib/jobs/defineJob";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";

export const WriteStoryDefinition = defineJob({
  id: WRITE_STORY_JOB,
  payload: WriteStoryPayload,
  concurrency: 4,
});
