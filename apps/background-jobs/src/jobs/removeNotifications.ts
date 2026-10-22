import { Effect } from "effect";
import { RemoveNotificationsDefinition } from "#jobDefinitions/removeNotifications";
import { implementJob } from "#lib/jobs/index";
import { deleteNotificationsByDeleteKeyForAllMembers } from "#lib/notifications/cleanup";

export const RemoveNotifications = implementJob(RemoveNotificationsDefinition, {
  run: Effect.fn("RemoveNotificationsJob.run")(function* ({ deleteKey }) {
    yield* Effect.annotateCurrentSpan({ deleteKey });
    yield* deleteNotificationsByDeleteKeyForAllMembers(deleteKey);
  }),
});
