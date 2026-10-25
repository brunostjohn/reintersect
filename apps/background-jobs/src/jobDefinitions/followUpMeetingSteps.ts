import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const MeetingStepsStageSchema = Schema.Literal("reintersect", "unowned");

export type MeetingStepsStage = typeof MeetingStepsStageSchema.Type;

export const FollowUpMeetingStepsPayload = Schema.Struct({
  callId: Schema.String,
  stage: MeetingStepsStageSchema,
});

export type FollowUpMeetingStepsPayload = typeof FollowUpMeetingStepsPayload.Type;

export const FollowUpMeetingStepsDefinition = defineJob({
  id: "follow-up-meeting-steps",
  payload: FollowUpMeetingStepsPayload,
});
