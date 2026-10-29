import { defineJob } from "#lib/jobs/defineJob";
import { RECORD_STORY_MEMORY_JOB, RecordStoryMemoryPayload } from "#stories/memory/contract";

export const RecordStoryMemoryDefinition = defineJob({
  id: RECORD_STORY_MEMORY_JOB,
  payload: RecordStoryMemoryPayload,
});
