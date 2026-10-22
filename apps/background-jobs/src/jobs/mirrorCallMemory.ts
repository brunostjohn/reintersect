import { Effect } from "effect";
import { MirrorCallMemoryDefinition } from "#jobDefinitions/mirrorCallMemory";
import { implementJob } from "#lib/jobs/index";
import { mirrorCallMemory } from "#memory/callMirror";

export const MirrorCallMemory = implementJob(MirrorCallMemoryDefinition, {
  run: Effect.fn("jobs.mirrorCallMemory")(function* ({ callId, transcriptVersion }) {
    yield* mirrorCallMemory({ callId, transcriptVersion });
  }),
});
