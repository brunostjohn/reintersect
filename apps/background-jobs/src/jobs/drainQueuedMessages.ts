import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";

export const DrainQueuedMessages = createJob({
  id: "drain-queued-messages",
  payload: Schema.Struct({ conversationId: Schema.String }),
  run: Effect.fn("jobs.drainQueuedMessages")(function* ({ conversationId }) {
    const scheduling = yield* QueuedMessageScheduling;

    yield* scheduling.scheduleQueueDrain(conversationId);
  }),
});
