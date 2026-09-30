import { Effect, Schema } from "effect";
import { captureListenerFailed } from "#calls/live/analytics";
import { listenToCall } from "#calls/live/listener";
import { createJob, LONG_RUNNING_JOB_STALL_OPTIONS } from "#lib/jobs/index";

export const ListenCall = createJob({
  id: "listen-call",
  ...LONG_RUNNING_JOB_STALL_OPTIONS,
  payload: Schema.Struct({ callId: Schema.String }),
  concurrency: 4,
  run: Effect.fn("ListenCallJob.run")(function* ({ callId }) {
    yield* listenToCall(callId);
  }),
  onFinalFailure: Effect.fn("ListenCallJob.onFinalFailure")(function* ({ callId }) {
    yield* captureListenerFailed(callId);
  }),
});
