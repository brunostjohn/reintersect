import { NotificationKeys } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { RemovePostDecisionNotificationsDefinition } from "#jobDefinitions/removePostDecisionNotifications";
import { implementJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";

export const RemovePostDecisionNotifications = implementJob(
  RemovePostDecisionNotificationsDefinition,
  {
    run: Effect.fn("RemovePostDecisionNotificationsJob.run")(function* ({ decisionId }) {
      yield* Effect.annotateCurrentSpan({ decisionId });

      yield* deleteNotificationsByDeleteKeyForAllMembers(NotificationKeys.decision(decisionId));
    }),
  },
);
