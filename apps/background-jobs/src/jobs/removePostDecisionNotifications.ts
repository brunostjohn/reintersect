import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";

export const RemovePostDecisionNotifications = createJob({
  id: "remove-post-decision-notifications",
  payload: Schema.Struct({
    decisionId: Schema.String,
  }),
  run: Effect.fn("RemovePostDecisionNotificationsJob.run")(function* ({ decisionId }) {
    yield* Effect.annotateCurrentSpan({ decisionId });

    yield* deleteNotificationsByDeleteKeyForAllMembers(NotificationKeys.decision(decisionId));
  }),
});
