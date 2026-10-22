import { Effect } from "effect";
import { DrainQueuedMessagesDefinition } from "#jobDefinitions/drainQueuedMessages";
import { implementJob } from "#lib/jobs/index";
import { QueuedMessageScheduling } from "#services/queuedMessageScheduling";

export const DrainQueuedMessages = implementJob(DrainQueuedMessagesDefinition, {
  run: Effect.fn("jobs.drainQueuedMessages")(function* ({ conversationId }) {
    const scheduling = yield* QueuedMessageScheduling;

    yield* scheduling.scheduleQueueDrain(conversationId);
  }),
});
