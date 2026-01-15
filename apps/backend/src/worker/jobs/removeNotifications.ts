import { createJob } from "@/worker/lib/jobs";
import { Effect, Schema } from "effect";
import { deleteNotificationsByDeleteKey } from "../lib/notifications/util";

export const RemoveNotifications = createJob({
  id: "remove-notifications",
  payload: Schema.Struct({
    deleteKey: Schema.String,
  }),
  run: Effect.fn("RemoveNotificationsJob.run")(function* ({ deleteKey }) {
    yield* Effect.annotateCurrentSpan({ deleteKey });
    yield* deleteNotificationsByDeleteKey(deleteKey);
  }),
});
