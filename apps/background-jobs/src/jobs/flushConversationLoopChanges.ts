import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { flushLoopDigest } from "#notifications/circleChat/loopWindow";

export const FlushConversationLoopChanges = createJob({
  id: "flush-conversation-loop-changes",
  payload: Schema.Struct({ teamId: Schema.String }),
  run: Effect.fn("FlushConversationLoopChangesJob.run")(function* ({ teamId }) {
    yield* flushLoopDigest(teamId);
  }),
});
