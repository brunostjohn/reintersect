import { defineJob } from "#lib/jobs/defineJob";
import { FIND_STORY_THREAD_JOB, FindStoryThreadPayload } from "#stories/thread/contract";

export const FindStoryThreadDefinition = defineJob({
  id: FIND_STORY_THREAD_JOB,
  payload: FindStoryThreadPayload,
  concurrency: 4,
});
