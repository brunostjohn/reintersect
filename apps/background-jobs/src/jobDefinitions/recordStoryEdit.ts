import { defineJob } from "#lib/jobs/defineJob";
import { RECORD_STORY_EDIT_JOB, RecordStoryEditPayload } from "#stories/edits/contract";

export const RecordStoryEditDefinition = defineJob({
  id: RECORD_STORY_EDIT_JOB,
  payload: RecordStoryEditPayload,
});
