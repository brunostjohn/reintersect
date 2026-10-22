import { Schema } from "effect";
import { defineJob } from "#lib/jobs/defineJob";

export const ScoreNotificationRelevanceDefinition = defineJob({
  id: "score-notification-relevance",
  payload: Schema.Struct({
    notificationIds: Schema.Array(Schema.String),
    postId: Schema.String,
    replyIds: Schema.optionalWith(Schema.Array(Schema.String), { default: () => [] }),
  }),
  concurrency: 2,
});
