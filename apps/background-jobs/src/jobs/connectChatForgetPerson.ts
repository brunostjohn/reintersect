import { Effect, Schema } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { forgetChatPerson } from "#connect/chat/forget";
import { createJob } from "#lib/jobs/index";

export const ConnectChatForgetPerson = createJob({
  id: "connect-chat-forget-person",
  payload: Schema.Struct({ peerId: Schema.String, externalUserId: Schema.String }),
  run: Effect.fn("ConnectChatForgetPersonJob.run")(function* (target) {
    yield* forgetChatPerson(target).pipe(
      Effect.provide(CircleTimelineWriter.DefaultWithoutDependencies),
    );
  }),
});
