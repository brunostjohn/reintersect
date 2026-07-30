import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { queuePushNotificationDismissals } from "#lib/notifications/pushDismissals";

export const QueuePushNotificationDismissals = createJob({
  id: "queue-push-notification-dismissals",
  payload: Schema.Struct({
    userId: Schema.String,
    ids: Schema.Array(Schema.String),
  }),
  run: Effect.fn("QueuePushNotificationDismissalsJob.run")(function* ({ userId, ids }) {
    yield* queuePushNotificationDismissals(userId, ids);
  }),
});
