import type { Job, JobsOptions } from "bullmq";
import type { AddNotificationOptions } from "#exports/services/notifications";
import type { NotificationIds } from "#notificationsList";
import { Context, Effect, Layer } from "effect";
import { Notifications } from "#exports/services/notifications";

interface ScheduledNotification {
  id: NotificationIds;
  payload: unknown;
  idempotencyKey: string;
  actorId?: string;
  options: JobsOptions;
}

export class NotificationsTest extends Context.Tag(
  "@reintersect/effect/testFixtures/notifications",
)<
  NotificationsTest,
  {
    getScheduledNotifications: Effect.Effect<ScheduledNotification[]>;
  }
>() {}

const NotificationsTestLive = Layer.effect(
  NotificationsTest,
  Effect.sync(() => {
    const scheduledNotifications = [] as ScheduledNotification[];

    return {
      getScheduledNotifications: Effect.succeed(scheduledNotifications),
    };
  }),
);

const NotificationsTestService = Layer.effect(
  Notifications,
  Effect.gen(function* () {
    const test = yield* NotificationsTest;

    const addNotification = Effect.fn("notifications.add.test")(function* <
      Id extends NotificationIds,
    >(id: Id, { payload, idempotencyKey, actorId, ...options }: AddNotificationOptions<Id>) {
      const notifications = yield* test.getScheduledNotifications;
      notifications.push({ id, payload, idempotencyKey, actorId, options });
      return { id: `${id}-${idempotencyKey}` } as unknown as Job;
    });

    (addNotification as any)._tag = "@reintersect/backend/notifications/Notifications";

    return addNotification as unknown as Notifications;
  }),
);

export const NotificationsTestLayer = Layer.mergeAll(
  NotificationsTestLive,
  NotificationsTestService.pipe(Layer.provide(NotificationsTestLive)),
);
