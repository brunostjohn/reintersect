import { defineJob } from "#lib/jobs/defineJob";
import {
  REFILTER_STORY_BRIEFS_JOB,
  RefilterStoryBriefsPayload,
} from "#stories/brief/refilterContract";

export const RefilterStoryBriefsDefinition = defineJob({
  id: REFILTER_STORY_BRIEFS_JOB,
  payload: RefilterStoryBriefsPayload,
});
