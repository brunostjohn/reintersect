import { Effect } from "effect";
import { discardRoomBuffer } from "#calls/refine/buffer";
import { finishCallSpeakers } from "#calls/refine/finish";
import { refineCallSpeakers } from "#calls/refine/refine";
import { RefineCallSpeakersDefinition } from "#jobDefinitions/refineCallSpeakers";
import { implementJob } from "#lib/jobs/index";
import { withCallSpeakerRelabels } from "#stories/voice/notify";

export const RefineCallSpeakers = implementJob(RefineCallSpeakersDefinition, {
  run: Effect.fn("jobs.refineCallSpeakers.run")(function* ({ callId }) {
    yield* Effect.annotateCurrentSpan({ "call.id": callId });
    yield* refineCallSpeakers(callId).pipe(withCallSpeakerRelabels(callId));
    yield* finishCallSpeakers(callId);
  }),
  onFinalFailure: Effect.fn("jobs.refineCallSpeakers.onFinalFailure")(function* ({ callId }) {
    yield* discardRoomBuffer(callId).pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("Couldn't delete a room buffer after refining failed", {
          callId,
          error,
        }),
      ),
    );
    yield* finishCallSpeakers(callId);
  }),
});
