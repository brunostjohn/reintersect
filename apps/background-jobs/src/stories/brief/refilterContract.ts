import { Schema } from "effect";

export const REFILTER_STORY_BRIEFS_JOB = "refilter-story-briefs";

export const RefilterStoryBriefsPayload = Schema.Struct({
  organizationId: Schema.NonEmptyString,
  memberId: Schema.NonEmptyString,
});
