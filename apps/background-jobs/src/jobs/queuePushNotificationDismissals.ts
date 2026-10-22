import { Effect } from "effect";
import { QueuePushNotificationDismissalsDefinition } from "#jobDefinitions/queuePushNotificationDismissals";
import { implementJob } from "#lib/jobs/index";
import { queuePushNotificationDismissals } from "#lib/notifications/pushDismissals";

export const QueuePushNotificationDismissals = implementJob(
  QueuePushNotificationDismissalsDefinition,
  {
    run: Effect.fn("QueuePushNotificationDismissalsJob.run")(function* ({ userId, ids }) {
      yield* queuePushNotificationDismissals(userId, ids);
    }),
  },
);
