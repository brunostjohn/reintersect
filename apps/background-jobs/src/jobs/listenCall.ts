import { Effect } from "effect";
import { captureListenerFailed } from "#calls/live/analytics";
import { listenToCall } from "#calls/live/listener";
import { ListenCallDefinition } from "#jobDefinitions/listenCall";
import { implementJob } from "#lib/jobs/index";

export const ListenCall = implementJob(ListenCallDefinition, {
  run: Effect.fn("ListenCallJob.run")(function* ({ callId }) {
    yield* listenToCall(callId);
  }),
  onFinalFailure: Effect.fn("ListenCallJob.onFinalFailure")(function* ({ callId }) {
    yield* captureListenerFailed(callId);
  }),
});
