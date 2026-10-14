import type { AddJobError, GetQueueError } from "#exports/errors/index";
import type {
  LoopDigestFlushRequest,
  StatusChangeNotificationRequest,
} from "#notifications/circleChat/types";
import { Context, Effect } from "effect";

export const CHAT_NOTIFICATION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 1000, jitter: 0.2 },
} as const;

export class CircleChatNotificationScheduling extends Context.Tag(
  "@reintersect/background-jobs/CircleChatNotificationScheduling",
)<
  CircleChatNotificationScheduling,
  {
    readonly statusChanged: (
      request: StatusChangeNotificationRequest,
    ) => Effect.Effect<void, AddJobError | GetQueueError>;
    readonly flushLoopDigest: (
      request: LoopDigestFlushRequest,
    ) => Effect.Effect<void, AddJobError | GetQueueError>;
  }
>() {}

const statusChangeNotQueued =
  (request: StatusChangeNotificationRequest) => (error: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't queue the circle chat status notifications", {
      error: error._tag,
      ...request,
    });

export const scheduleStatusChangeNotifications = Effect.fn(
  "circleChat.notifications.scheduleStatusChange",
)(function* (request: StatusChangeNotificationRequest) {
  const scheduling = yield* Effect.serviceOption(CircleChatNotificationScheduling);

  yield* Effect.transposeMapOption(scheduling, ({ statusChanged }) =>
    statusChanged(request).pipe(
      Effect.catchTags({
        AddJobError: statusChangeNotQueued(request),
        GetQueueError: statusChangeNotQueued(request),
      }),
    ),
  );
});
