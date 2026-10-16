import { Effect, Layer } from "effect";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { Notifications } from "#exports/services/notifications";
import { NotificationKeys } from "#notifications/utils";
import { AppPublishScheduling, type NotifyPublishAdminsOptions } from "./publishScheduling";

export const AppPublishSchedulerLive = Layer.effect(
  AppPublishScheduling,
  Effect.gen(function* () {
    const schedule = yield* BackgroundJobs;
    const notify = yield* Notifications;

    return AppPublishScheduling.of({
      notifyAdmins: Effect.fn("ai.appBuilder.notifyAdmins")(function* ({
        requestId,
        actorId,
      }: NotifyPublishAdminsOptions) {
        yield* notify("app-publish-requested", {
          payload: { requestId },
          idempotencyKey: requestId,
          actorId,
        });
      }),
      clearSuperseded: Effect.fn("ai.appBuilder.clearSupersededNotifications")(function* (
        requestIds: ReadonlyArray<string>,
      ) {
        yield* Effect.forEach(
          requestIds,
          (requestId) =>
            schedule("remove-notifications", {
              payload: { deleteKey: NotificationKeys.appPublishRequest(requestId) },
              idempotencyKey: requestId,
            }),
          { discard: true },
        );
      }),
    });
  }),
);
