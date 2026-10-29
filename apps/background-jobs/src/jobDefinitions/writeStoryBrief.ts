import { defineJob } from "#lib/jobs/defineJob";
import { LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/stallOptions";
import { WRITE_STORY_BRIEF_JOB, WriteStoryBriefPayload } from "#stories/brief/contract";

export const WriteStoryBriefDefinition = defineJob({
  id: WRITE_STORY_BRIEF_JOB,
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: WriteStoryBriefPayload,
  concurrency: 2,
});
