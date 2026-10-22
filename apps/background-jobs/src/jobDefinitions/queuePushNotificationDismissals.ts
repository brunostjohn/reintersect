import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const QueuePushNotificationDismissalsDefinition = defineJob({
  id: "queue-push-notification-dismissals",
  payload: Schema.Struct({
    userId: Schema.String,
    ids: Schema.Array(Schema.String),
  }),
});
