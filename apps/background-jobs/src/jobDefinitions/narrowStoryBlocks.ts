import { defineJob } from "#lib/jobs/defineJob";
import { NARROW_STORY_BLOCKS_JOB, NarrowStoryBlocksPayload } from "#stories/edits/contract";

export const NarrowStoryBlocksDefinition = defineJob({
  id: NARROW_STORY_BLOCKS_JOB,
  payload: NarrowStoryBlocksPayload,
});
