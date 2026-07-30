import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKey } from "#lib/notifications/util";
import { NotificationDeleteKeySchema } from "#notifications/utils";

export const RemoveNotifications = createJob({
  id: "remove-notifications",
  payload: Schema.Struct({
    deleteKey: NotificationDeleteKeySchema,
  }),
  run: Effect.fn("RemoveNotificationsJob.run")(function* ({ deleteKey }) {
    yield* Effect.annotateCurrentSpan({ deleteKey });
    yield* deleteNotificationsByDeleteKey(deleteKey);
  }),
});
