import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { mirrorDecisionMemory } from "#memory/decisionMirror";

export const MirrorDecisionMemory = createJob({
  id: "mirror-decision-memory",
  payload: Schema.Struct({ decisionId: Schema.String, postId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("jobs.mirrorDecisionMemory")(function* ({ decisionId, postId }) {
    yield* mirrorDecisionMemory({ decisionId, postId });
  }),
});
