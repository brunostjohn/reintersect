import { Effect } from "effect";
import { MirrorDecisionMemoryDefinition } from "#jobDefinitions/mirrorDecisionMemory";
import { implementJob } from "#lib/jobs/index";
import { mirrorDecisionMemory } from "#memory/decisionMirror";

export const MirrorDecisionMemory = implementJob(MirrorDecisionMemoryDefinition, {
  run: Effect.fn("jobs.mirrorDecisionMemory")(function* ({ decisionId, postId }) {
    yield* mirrorDecisionMemory({ decisionId, postId });
  }),
});
