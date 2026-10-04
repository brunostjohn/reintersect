import { Effect, Schema } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { retitleSlackConversation } from "#connect/slack/title";
import { createJob } from "#lib/jobs/index";

export const ConnectSlackTitle = createJob({
  id: "connect-slack-title",
  payload: Schema.Struct({ objectId: Schema.String }),
  run: Effect.fn("ConnectSlackTitleJob.run")(function* ({ objectId }) {
    const outcome = yield* retitleSlackConversation(objectId).pipe(
      Effect.provide(CircleTimelineWriter.DefaultWithoutDependencies),
    );

    yield* Effect.annotateCurrentSpan({
      "connect.object_id": objectId,
      "connect.slack.title.outcome": outcome,
    });
  }),
});
