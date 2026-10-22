import { Effect } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { forgetChatPerson } from "#connect/chat/forget";
import { ConnectChatForgetPersonDefinition } from "#jobDefinitions/connectChatForgetPerson";
import { implementJob } from "#lib/jobs/index";

export const ConnectChatForgetPerson = implementJob(ConnectChatForgetPersonDefinition, {
  run: Effect.fn("ConnectChatForgetPersonJob.run")(function* (target) {
    yield* forgetChatPerson(target).pipe(
      Effect.provide(CircleTimelineWriter.DefaultWithoutDependencies),
    );
  }),
});
