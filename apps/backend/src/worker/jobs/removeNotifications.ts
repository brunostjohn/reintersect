import { Effect, Schema } from "effect";
import { createJob } from "@/worker/lib/jobs";
import { deleteNotificationsByDeleteKey } from "@/worker/lib/notifications/util";
import { NotificationDeleteKeySchema } from "@/worker/notifications/utils";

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
