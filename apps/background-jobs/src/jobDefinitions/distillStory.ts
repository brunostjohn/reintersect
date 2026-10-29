import { defineJob } from "#lib/jobs/defineJob";
import { DISTILL_STORY_JOB, DistillStoryPayload } from "#stories/distill/contract";

export const DistillStoryDefinition = defineJob({
  id: DISTILL_STORY_JOB,
  payload: DistillStoryPayload,
  concurrency: 4,
});
