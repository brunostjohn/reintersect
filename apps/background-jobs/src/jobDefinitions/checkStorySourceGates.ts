import { defineJob } from "#lib/jobs/defineJob";
import {
  CHECK_STORY_SOURCE_GATES_JOB,
  CheckStorySourceGatesPayload,
} from "#stories/regate/contract";

export const CheckStorySourceGatesDefinition = defineJob({
  id: CHECK_STORY_SOURCE_GATES_JOB,
  payload: CheckStorySourceGatesPayload,
});
