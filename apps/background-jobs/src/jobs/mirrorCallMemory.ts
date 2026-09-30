import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { mirrorCallMemory } from "#memory/callMirror";

export const MirrorCallMemory = createJob({
  id: "mirror-call-memory",
  payload: Schema.Struct({ callId: Schema.String, transcriptVersion: Schema.Number }),
  concurrency: 4,
  run: Effect.fn("jobs.mirrorCallMemory")(function* ({ callId, transcriptVersion }) {
    yield* mirrorCallMemory({ callId, transcriptVersion });
  }),
});
