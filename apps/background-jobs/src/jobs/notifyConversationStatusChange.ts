import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { notifyConversationStatusChange } from "#notifications/circleChat/statusChange";

export const NotifyConversationStatusChange = createJob({
  id: "notify-conversation-status-change",
  payload: Schema.Struct({
    teamId: Schema.String,
    postId: Schema.String,
    changeId: Schema.String,
  }),
  run: Effect.fn("NotifyConversationStatusChangeJob.run")(function* (request) {
    yield* notifyConversationStatusChange(request);
  }),
});
