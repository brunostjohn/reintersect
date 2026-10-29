import { defineJob } from "#lib/jobs/defineJob";
import { DISTILL_STORIES_JOB, DistillStoriesPayload } from "#stories/distill/contract";

export const DistillStoriesDefinition = defineJob({
  id: DISTILL_STORIES_JOB,
  payload: DistillStoriesPayload,
});
