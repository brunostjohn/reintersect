import { defineJob } from "#lib/jobs/defineJob";
import { MERGE_STORIES_JOB, MergeStoriesPayload } from "#stories/jobs/contract";

export const MergeStoriesDefinition = defineJob({
  id: MERGE_STORIES_JOB,
  payload: MergeStoriesPayload,
});
