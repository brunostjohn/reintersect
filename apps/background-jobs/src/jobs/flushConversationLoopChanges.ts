import { Effect } from "effect";
import { FlushConversationLoopChangesDefinition } from "#jobDefinitions/flushConversationLoopChanges";
import { implementJob } from "#lib/jobs/index";
import { flushLoopDigest } from "#notifications/circleChat/loopWindow";

export const FlushConversationLoopChanges = implementJob(FlushConversationLoopChangesDefinition, {
  run: Effect.fn("FlushConversationLoopChangesJob.run")(function* ({ teamId }) {
    yield* flushLoopDigest(teamId);
  }),
});
