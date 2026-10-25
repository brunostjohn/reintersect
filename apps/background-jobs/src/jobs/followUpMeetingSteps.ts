import { Effect } from "effect";
import { followUpMeetingSteps } from "#circleChat/proactive/meetingSteps";
import { FollowUpMeetingStepsDefinition } from "#jobDefinitions/followUpMeetingSteps";
import { implementJob } from "#lib/jobs/index";

export const FollowUpMeetingSteps = implementJob(FollowUpMeetingStepsDefinition, {
  run: Effect.fn("FollowUpMeetingStepsJob.run")(function* (payload) {
    const result = yield* followUpMeetingSteps(payload);

    yield* Effect.annotateCurrentSpan({
      "circle_chat.proactive.meeting_steps.stage": payload.stage,
      "circle_chat.proactive.meeting_steps.result": result,
    });
  }),
});
