import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";
import { NotificationDeleteKeySchema } from "#notifications/utils";

export const RemoveNotifications = createJob({
  id: "remove-notifications",
  payload: Schema.Struct({
    deleteKey: NotificationDeleteKeySchema,
  }),
  run: Effect.fn("RemoveNotificationsJob.run")(function* ({ deleteKey }) {
    yield* Effect.annotateCurrentSpan({ deleteKey });
    yield* deleteNotificationsByDeleteKeyForAllMembers(deleteKey);
  }),
});
